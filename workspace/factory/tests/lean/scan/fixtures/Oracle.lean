/-
The oracle for the scan's lexer: parses each file named on the command line with Lean's own
parser (header, then command by command, no elaboration) and prints every leaf of the syntax
trees with its byte range, one JSON object per line.

  {"file":0,"path":…,"errors":n,"endPos":b}     once per file
  {"file":0,"error":…,"line":l,"col":c}         once per parse error
  {"file":0,"k":kind,"s":start,"e":end,"t":text} once per leaf

kind is "atom" (a keyword or symbol), "ident", or "lit:<node kind>" for a literal, a field index
or the body of a doc comment, reported as one leaf.

The environment is Init plus Std, whatever the file imports: a file that declares syntax of its
own is parsed without it, and the errors that follow from that are counted in "errors".
Run from a folder that holds a lean-toolchain file:  lean --run Oracle.lean <file>...
-/
import Lean
open Lean Parser

partial def leaves (stx : Syntax) (acc : Array (String × Nat × Nat × String)) : Array (String × Nat × Nat × String) :=
  match stx with
  | .atom (.original _ pos _ endPos) val => acc.push ("atom", pos.byteIdx, endPos.byteIdx, val)
  | .ident (.original _ pos _ endPos) raw _ _ => acc.push ("ident", pos.byteIdx, endPos.byteIdx, raw.toString)
  | .node _ kind args =>
    if kind == strLitKind || kind == charLitKind || kind == numLitKind || kind == scientificLitKind
        || kind == nameLitKind || kind == interpolatedStrLitKind || kind == fieldIdxKind
        || kind == `Lean.Parser.Command.commentBody || kind == `Lean.Parser.Command.versoCommentBody then
      match stx.getPos?, stx.getTailPos? with
      | some p, some e => acc.push (s!"lit:{kind}", p.byteIdx, e.byteIdx, "")
      | _, _ => acc
    else
      args.foldl (fun acc a => leaves a acc) acc
  | _ => acc

unsafe def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let env ← importModules #[{ module := `Init }, { module := `Std }] {} 0 (loadExts := true)
  let mut fileIdx := 0
  for path in args do
    let input ← IO.FS.readFile path
    let ictx := mkInputContext input path (normalizeLineEndings := false)
    let (header, mps0, msgs0) ← parseHeader ictx
    let mut acc := leaves header.raw #[]
    let mut mps := mps0
    let mut msgs := msgs0
    let pmctx : ParserModuleContext := { env, options := {} }
    let mut fuel := 100000
    while fuel > 0 do
      fuel := fuel - 1
      let (cmd, mps', msgs') := parseCommand ictx pmctx mps msgs
      mps := mps'
      msgs := msgs'
      acc := leaves cmd acc
      if isTerminalCommand cmd then break
    let errors := msgs.toList.filter (·.severity == .error)
    IO.println (Json.compress (Json.mkObj [("file", toJson fileIdx), ("path", toJson path), ("errors", toJson errors.length), ("endPos", toJson mps.pos.byteIdx)]))
    for e in errors do
      IO.println (Json.compress (Json.mkObj [("file", toJson fileIdx), ("error", toJson (← e.data.toString)), ("line", toJson e.pos.line), ("col", toJson e.pos.column)]))
    for (k, s, e, t) in acc do
      IO.println (Json.compress (Json.mkObj [("file", toJson fileIdx), ("k", toJson k), ("s", toJson s), ("e", toJson e), ("t", toJson t)]))
    fileIdx := fileIdx + 1
  return 0
