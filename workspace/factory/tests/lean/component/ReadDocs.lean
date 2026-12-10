import Lean
/-!
Test tool, not part of the kit: loads the named compiled modules and nothing else, and prints the
doc string of every constant they declare, one `<name>\t<doc>` line each, sorted by name.
Run from a built package: `lake env lean --run <this file> Spec`
-/
open Lean

def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  let mods := args.map (·.toName)
  let env ← importModules (mods.toArray.map fun m => { module := m }) {}
  for m in mods do
    let some idx := env.getModuleIdx? m | throw <| IO.userError s!"module {m} not loaded"
    let mut rows : Array (String × String) := #[]
    for (n, _) in env.constants.toList do
      if env.getModuleIdxFor? n == some idx then
        if let some doc ← findSimpleDocString? env n (includeBuiltin := false) then
          rows := rows.push (n.toString, doc.replace "\n" "\\n")
    for (n, doc) in rows.qsort (fun a b => a.1 < b.1) do
      IO.println s!"{n}\t{doc}"
  return 0
