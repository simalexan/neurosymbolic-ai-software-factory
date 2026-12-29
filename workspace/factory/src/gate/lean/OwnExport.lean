module

public meta import Lean.Environment
public meta import Lean.Util.Path
public meta import LeanExport.Basic
/-!
The gate's own exporter, for the paranoid level.

  lean --run OwnExport.lean <out.ndjson> <Module> [<Module> ...]

It loads the named compiled modules as data, takes every constant declared in exactly those
modules (private and generated ones included), and writes them, closed under dependencies, to
`<out.ndjson>` in the toolchain's `leanexport` format. The independent kernels read that file.

It elaborates no component source and runs no component code: `importModules` is called with
`loadExts := false`, so no extension table of a component module is read and no initializer runs.

It is a `module`, and its imports are `meta`, for one reason: Lean then loads only the public part of
its own library for this program. As a plain file it also mapped the private part, 1.3 GB that nothing
here reads, and on a machine short of memory the export then took up to 28 seconds. The written file
is the same byte for byte.

Unsafe and partial constants are left out. The kernel does not check them and the independent
kernels refuse them; a theorem cannot refer to one, and the auditor's `flags` check reports them.

On success it prints one line to stdout, `{"modules":m,"constants":n,"skipped":k}`, and exits 0.
Exit 2: wrong arguments, or nothing to export. A module that cannot be loaded ends the program
with Lean's own message and exit code 1. The gate treats every exit code but 0 as a failure.
The gate does not take the counts on trust: it reads the names back from the written file.

The order of the constants is fixed (sorted by name), so the same compiled modules give the same
file, byte for byte.
-/
set_option autoImplicit false

open Lean

meta def usage : String := "usage: OwnExport.lean <out.ndjson> <Module> [<Module> ...]"

public meta def main (args : List String) : IO UInt32 := do
  match args with
  | out :: first :: rest =>
    let modules := (first :: rest).map String.toName
    if modules.any Name.isAnonymous then
      IO.eprintln usage
      return 2
    initSearchPath (← findSysroot)
    let env ← importModules (modules.toArray.map fun m => { module := m }) {} (trustLevel := 0) (loadExts := false)
    let moduleNames := env.header.moduleNames
    let mut own : Array Name := #[]
    let mut skipped : Nat := 0
    for (name, info) in env.constants.map₁ do
      if let some idx := env.getModuleIdxFor? name then
        if modules.contains moduleNames[idx.toNat]! then
          if info.isUnsafe || info.isPartial then skipped := skipped + 1
          else own := own.push name
    if own.isEmpty then
      IO.eprintln "OwnExport: the named modules declare no constant to export"
      return 2
    -- Hash-map order differs from run to run; the file must not.
    let sorted := own.qsort fun a b => a.toString < b.toString
    IO.FS.withFile out .write fun handle =>
      IO.withStdout (IO.FS.Stream.ofHandle handle) (LeanExport.dumpEnv env (some sorted.toList) [])
    IO.println s!"\{\"modules\":{modules.length},\"constants\":{sorted.size},\"skipped\":{skipped}}"
    return 0
  | _ =>
    IO.eprintln usage
    return 2
