/-
Prints the parser tables of the running Lean for the modules named on the command line:
the token table (T), the tokens of scoped notations with their namespace (S), and per syntax
category the first tokens of its leading (L) and trailing (R) parsers.

Run from a folder that holds a lean-toolchain file:  lean --run Dump.lean Init Std
The output for Lean 4.36.0 is tests/scan/fixtures/lean/parser-tables-4.36.0.txt, and the T lines
are the token table in src/scan/lean-tokens.ts. A plain `import Std` does not pull in all of Init,
while every ordinary file imports Init, so both roots are named.
-/
import Lean
open Lean Parser

def quoted (s : String) : String := (toJson s).compress

unsafe def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let modules := args.toArray.map fun a => ({ module := a.toName } : Import)
  let env ← importModules modules {} 0 (loadExts := true)
  let state := parserExtension.getState env
  let tokens := (state.tokens.findPrefix "").qsort (· < ·)
  IO.println s!"TOKENS {tokens.size}"
  for t in tokens do IO.println s!"T {quoted t}"
  let stack := parserExtension.ext.getState env
  let scopedTokens := stack.scopedEntries.map.fold (init := (#[] : Array (String × String))) fun acc ns entries =>
    entries.foldl (init := acc) fun acc entry =>
      match entry with
      | .token v => acc.push (ns.toString, v)
      | _ => acc
  let scopedTokens := scopedTokens.qsort (fun a b => a.1 < b.1 || (a.1 == b.1 && a.2 < b.2))
  IO.println s!"SCOPED {scopedTokens.size}"
  for (ns, t) in scopedTokens do IO.println s!"S {quoted ns} {quoted t}"
  let categories := state.categories.toList.toArray.qsort (fun a b => a.1.toString < b.1.toString)
  for (name, category) in categories do
    let behavior := match category.behavior with | .default => "default" | .symbol => "symbol" | .both => "both"
    let leading := (category.tables.leadingTable.toList.map (·.1.toString)).toArray.qsort (· < ·)
    let trailing := (category.tables.trailingTable.toList.map (·.1.toString)).toArray.qsort (· < ·)
    IO.println s!"CATEGORY {name} {behavior} leading={leading.size} trailing={trailing.size} leadingParsers={category.tables.leadingParsers.length} trailingParsers={category.tables.trailingParsers.length}"
    for t in leading do IO.println s!"L {name} {quoted t}"
    for t in trailing do IO.println s!"R {name} {quoted t}"
  return 0
