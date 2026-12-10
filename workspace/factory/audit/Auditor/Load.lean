import Lean.Util.Path
import Auditor.Loaded

/-!
Loading compiled modules as data.

`importModules (loadExts := false)` maps the `.olean` files and builds the table of constants.
It runs no initializer and elaborates no source text, so nothing a component wrote executes
inside the auditor.
-/

namespace Auditor
open Lean

/--
Replaces every absolute path the auditor knows about by a tag. Error text from Lean's loader
names files by absolute path, and a detail must read the same in every temp tree.
-/
def scrubPaths (tags : Array (String × String)) (text : String) : String :=
  -- Longest first, so a search path entry inside the toolchain is not half replaced.
  let ordered := tags.qsort fun a b => a.1.length > b.1.length
  ordered.foldl (init := text) fun acc (path, tag) =>
    -- A tag for "/" or for an empty entry would rewrite every path in the text.
    if path.length < 2 then acc else acc.replace path tag

private def pathTags (sysroot : System.FilePath) : IO (Array (String × String)) := do
  let mut tags : Array (String × String) := #[(sysroot.toString, "<toolchain>")]
  if let some real ← (some <$> IO.FS.realPath sysroot) <|> pure none then
    tags := tags.push (real.toString, "<toolchain>")
  for entry in ← searchPathRef.get do
    tags := tags.push (entry.toString, "<lean-path>")
    if let some real ← (some <$> IO.FS.realPath entry) <|> pure none then
      tags := tags.push (real.toString, "<lean-path>")
  if let some cwd ← (some <$> IO.currentDir) <|> pure none then
    tags := tags.push (cwd.toString, "<cwd>")
  return tags

/-- Imports the given modules as data. `Except.error` carries a message with paths scrubbed. -/
def importAsData (modules : Array Name) (tags : Array (String × String)) :
    IO (Except String Environment) := do
  try
    let imports : Array Import := modules.map fun m => { module := m }
    -- trustLevel 0, no extension state, no initializers: the files are read, nothing is run.
    return .ok (← importModules imports {} (trustLevel := 0) (loadExts := false))
  catch e =>
    return .error (scrubPaths tags (toString e))

structure SearchSetup where
  libDir : String
  tags : Array (String × String)

/-- Sets Lean's search path from `LEAN_SYSROOT` and `LEAN_PATH`. -/
def setupSearchPath : IO (Except String SearchSetup) := do
  let sysroot ← try findSysroot catch _ =>
    return .error "cannot find the toolchain: set LEAN_SYSROOT (or run under `lake env`)"
  initSearchPath sysroot
  let libDir ← try IO.FS.realPath (← getLibDir sysroot) catch _ =>
    return .error "the toolchain has no lib/lean folder under LEAN_SYSROOT"
  unless ← libDir.isDir do
    return .error "the toolchain has no lib/lean folder under LEAN_SYSROOT"
  return .ok { libDir := libDir.toString, tags := ← pathTags sysroot }

/-- An `.olean` starts with a marker, a format version, the Lean version and the commit: 80 bytes
that are the same in every file one toolchain writes. -/
def headerLength : Nat := 80

private def readHeader (file : System.FilePath) : IO (Option ByteArray) := do
  try
    let handle ← IO.FS.Handle.mk file .read
    let bytes ← handle.read headerLength.toUSize
    return if bytes.size == headerLength then some bytes else none
  catch _ => return none

/-- The commit a header names: its last 40 bytes. -/
private def commitOf (header : ByteArray) : String :=
  String.ofList ((header.extract 40 headerLength).toList.map fun b => Char.ofNat b.toNat)

/--
The header every compiled module must carry: that of the toolchain's own `Init.olean`, which must
name the commit this auditor was built from. Loading a file written by another Lean is not safe,
so the mismatch is reported before anything is mapped into memory.
-/
private def toolchainHeader (libDir : String) : IO (Except String ByteArray) := do
  let some header ← readHeader (System.FilePath.mk libDir / "Init.olean")
    | return .error "the toolchain under LEAN_SYSROOT has no readable lib/lean/Init.olean"
  unless commitOf header == Lean.githash do
    return .error s!"the auditor was built with Lean commit {Lean.githash}, the toolchain under LEAN_SYSROOT is commit {commitOf header}: build the auditor with the toolchain it audits"
  return .ok header

/-- A component module must have a compiled file, written by this toolchain, before anything is imported. -/
private def unusableOlean (module : Name) (expected : ByteArray) : IO (Option String) := do
  let file ← try findOLean module catch _ =>
    return some s!"module {module}: no compiled .olean on the search path (LEAN_PATH)"
  unless ← file.pathExists do
    return some s!"module {module}: no compiled .olean on the search path (LEAN_PATH)"
  match ← readHeader file with
  | none => return some s!"module {module}: its .olean is unreadable or too short to be a compiled module"
  | some header =>
    if header == expected then return none
    return some s!"module {module}: its .olean was not written by the toolchain under LEAN_SYSROOT (the first {headerLength} bytes differ)"

/-- The toolchain's declaration of every name that a module outside the toolchain declares again. -/
private def repeatedToolchainNames (env : Environment) (inToolchain : NameSet) :
    Std.HashMap Name (ConstantInfo × Name) := Id.run do
  let mut outside : Std.HashSet Name := {}
  for m in env.header.moduleNames, data in env.header.moduleData do
    unless inToolchain.contains m do
      for name in data.constNames do outside := outside.insert name
  let mut repeated : Std.HashMap Name (ConstantInfo × Name) := {}
  for m in env.header.moduleNames, data in env.header.moduleData do
    if inToolchain.contains m then
      for name in data.constNames, ci in data.constants do
        if outside.contains name then repeated := repeated.insertIfNew name (ci, m)
  return repeated

/-- Loads every component module and whatever they import. -/
def load (request : Request) (setup : SearchSetup) : IO (Except String Loaded) := do
  let expected ← match ← toolchainHeader setup.libDir with
    | .ok header => pure header
    | .error e => return .error e
  let mut unusable : Array String := #[]
  for m in request.componentModules do
    if let some problem ← unusableOlean m expected then unusable := unusable.push problem
  unless unusable.isEmpty do
    return .error ("; ".intercalate unusable.toList)
  match ← importAsData request.componentModules setup.tags with
  | .error e => return .error s!"the compiled modules could not be loaded: {e}"
  | .ok env =>
    let mut inToolchain : NameSet := {}
    for m in env.header.moduleNames do
      let file ← try IO.FS.realPath (← findOLean m) catch _ =>
        return .error s!"module {m}: its .olean could not be located again after loading"
      if file.toString.startsWith (setup.libDir ++ "/") then
        inToolchain := inToolchain.insert m
      else unless request.componentModules.contains m do
        -- Kit modules and unlisted ones are only known now; they too must come from this toolchain.
        if let some problem ← unusableOlean m expected then return .error problem
    return .ok { env, request, inToolchain, toolchainVersion := repeatedToolchainNames env inToolchain }

end Auditor
