/-
The token-level oracle: for every sample (one JSON string per line of the input file) runs Lean's
own `whitespace` and then `tokenFn` again and again, and prints the byte range of each token it
reads, up to the end of the sample or the first error.

  {"tokens":[[start,end],…],"error":null | byte offset}

Run from a folder that holds a lean-toolchain file:  lean --run Tokens.lean samples.jsonl
-/
import Lean
open Lean Parser

unsafe def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let env ← importModules #[{ module := `Init }, { module := `Std }] {} 0 (loadExts := true)
  let table := getTokenTable env
  let pmctx : ParserModuleContext := { env, options := {} }
  for path in args do
    let lines := (← IO.FS.readFile path).splitOn "\n"
    for line in lines do
      if line.isEmpty then continue
      let sample ← IO.ofExcept (Json.parse line >>= fun j => j.getStr?)
      let ictx := mkInputContext sample "<sample>" (normalizeLineEndings := false)
      let mut s := whitespace.run ictx pmctx table (mkParserState ictx.inputString)
      let mut tokens : Array Json := #[]
      let mut error : Json := Json.null
      let mut fuel := 10000
      while fuel > 0 do
        fuel := fuel - 1
        if s.hasError then
          error := toJson s.pos.byteIdx
          break
        if ictx.atEnd s.pos then break
        let before := s.pos
        s := (tokenFn []).run ictx pmctx table s
        if s.hasError then
          error := toJson before.byteIdx
          break
        match s.stxStack.back.getPos?, s.stxStack.back.getTailPos? with
        | some p, some e => tokens := tokens.push (Json.arr #[toJson p.byteIdx, toJson e.byteIdx])
        | _, _ => pure ()
      IO.println (Json.compress (Json.mkObj [("tokens", Json.arr tokens), ("error", error)]))
  return 0
