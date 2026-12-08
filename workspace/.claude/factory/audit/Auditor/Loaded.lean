import Lean.Environment
import Auditor.Request

/-!
What every check works on: the compiled modules as loaded, the request, and which modules belong
to the toolchain. Built once by `Auditor.load`.
-/

namespace Auditor
open Lean

/-- Where a loaded module stands, decided from the request and from where its `.olean` lies. -/
inductive ModuleKind where
  /-- Listed in `componentModules` and in `frozenModules`. -/
  | frozen
  /-- Listed in `componentModules` only. -/
  | written
  /-- Its name lies under `kitModulePrefix`. -/
  | kit
  /-- Its `.olean` lies in the toolchain's library folder. -/
  | toolchain
  /-- None of the above: a module nobody listed. -/
  | foreign
  deriving BEq, Inhabited

structure Loaded where
  env : Environment
  request : Request
  /-- Modules whose `.olean` lies in the toolchain's library folder, by real path. -/
  inToolchain : NameSet
  /--
  For every name that a toolchain module declares and a module outside the toolchain declares
  again: the toolchain's declaration and its module. Lean lets two modules declare the same
  theorem and keeps whichever it loaded last, so which one the environment holds depends on the
  order of imports. The checks read the toolchain's, which is also the one `replay` builds on.
  -/
  toolchainVersion : Std.HashMap Name (ConstantInfo × Name) := {}

namespace Loaded

def moduleNames (l : Loaded) : Array Name := l.env.header.moduleNames

def kindOf (l : Loaded) (module : Name) : ModuleKind :=
  if l.request.frozenModules.contains module then .frozen
  else if l.request.componentModules.contains module then .written
  else if l.request.kitModulePrefix.isPrefixOf module then .kit
  else if l.inToolchain.contains module then .toolchain
  else .foreign

/-- The declaration the checks read for a name: the toolchain's if it has one, else the environment's. -/
def find? (l : Loaded) (constant : Name) : Option ConstantInfo :=
  match l.toolchainVersion[constant]? with
  | some (ci, _) => some ci
  | none => l.env.find? constant

/-- The module that declares a constant, if any loaded module does: the toolchain's if it has one,
else the first one loaded. -/
def moduleOf (l : Loaded) (constant : Name) : Option Name :=
  match l.toolchainVersion[constant]? with
  | some (_, module) => some module
  | none => do
    let idx ← l.env.getModuleIdxFor? constant
    l.env.header.moduleNames[idx.toNat]?

def dataOf (l : Loaded) (module : Name) : Option ModuleData := do
  let idx ← l.env.getModuleIdx? module
  l.env.header.moduleData[idx.toNat]?

/-- Direct imports of a loaded module, without repeats (a header lists `Init` twice). -/
def importsOf (l : Loaded) (module : Name) : Array Name :=
  match l.dataOf module with
  | none => #[]
  | some data => data.imports.foldl (init := #[]) fun acc imp =>
      if acc.contains imp.module then acc else acc.push imp.module

/-- Every module reachable from `module` through imports, `module` itself left out. -/
def importClosure (l : Loaded) (module : Name) : Array Name := Id.run do
  let mut seen : NameSet := {}
  let mut out : Array Name := #[]
  let mut todo := l.importsOf module
  while !todo.isEmpty do
    let next := todo.back!
    todo := todo.pop
    if seen.contains next then continue
    seen := seen.insert next
    out := out.push next
    todo := todo ++ l.importsOf next
  return out

/-- The component modules that are not frozen: the ones agents write or tools generate. -/
def writtenModules (l : Loaded) : Array Name :=
  l.request.componentModules.filter fun m => !l.request.frozenModules.contains m

end Loaded

/-- One line saying what was loaded, for the record. -/
def Loaded.summary (l : Loaded) : String := Id.run do
  let mut frozen := 0
  let mut written := 0
  let mut kit := 0
  let mut toolchain := 0
  let mut foreign := 0
  for m in l.moduleNames do
    match l.kindOf m with
    | .frozen => frozen := frozen + 1
    | .written => written := written + 1
    | .kit => kit := kit + 1
    | .toolchain => toolchain := toolchain + 1
    | .foreign => foreign := foreign + 1
  return s!"{l.moduleNames.size} modules loaded as data: {frozen} frozen, {written} written or generated, \
    {kit} kit, {toolchain} toolchain, {foreign} unlisted; Lean {Lean.versionString}"

end Auditor
