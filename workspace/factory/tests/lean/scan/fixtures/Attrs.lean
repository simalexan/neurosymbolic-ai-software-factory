/-
Prints the name of every attribute the running Lean knows for the modules named on the command
line, one per line, sorted.  Run:  lean --run Attrs.lean Init Std
The output for Lean 4.36.0 is tests/scan/fixtures/lean/attributes-4.36.0.txt.
-/
import Lean
open Lean

unsafe def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let modules := args.toArray.map fun a => ({ module := a.toName } : Import)
  let env ← importModules modules {} 0 (loadExts := true)
  let names := (getAttributeNames env).toArray.map (·.toString) |>.qsort (· < ·)
  for n in names do IO.println n
  return 0
