import Lean
/-!
Test tool, not part of the kit: loads the compiled module `Spec` as data and prints every constant
it declares, one line each: `<name> : <type> := <value>` (a dash where a constant has no value),
sorted by name. Two sources that give the same lines here mean the same thing to Lean's kernel.
Doc strings are not constants and are not printed.
Run with the folder that holds Spec.olean on LEAN_PATH: `lean --run DumpConstants.lean`
-/
open Lean

def main (_ : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  let env ← importModules #[{ module := `Spec }] {} (trustLevel := 0) (loadExts := false)
  let some idx := env.getModuleIdx? `Spec | throw <| IO.userError "module Spec is not loaded"
  let data := env.header.moduleData[idx.toNat]!
  let mut rows : Array String := #[]
  for c in data.constants do
    let value := match c.value? (allowOpaque := true) with
      | some v => toString v
      | none => "-"
    let kind := match c with
      | .axiomInfo _ => "axiom"
      | .defnInfo _ => "def"
      | .thmInfo _ => "theorem"
      | .opaqueInfo _ => "opaque"
      | .quotInfo _ => "quot"
      | .inductInfo _ => "inductive"
      | .ctorInfo _ => "constructor"
      | .recInfo _ => "recursor"
    let row := s!"{kind} {c.name} : {c.type} := {value}"
    rows := rows.push (row.replace "\n" " ")
  for row in rows.qsort (· < ·) do
    IO.println row
  return 0
