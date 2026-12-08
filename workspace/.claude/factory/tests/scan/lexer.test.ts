import { test } from "node:test";
import assert from "node:assert/strict";
import { lexLean } from "../../src/scan/lexer.ts";
import type { Token } from "../../src/scan/lexer.ts";

/** The tokens Lean would hand to its parser, as "kind:text" (keywords are marked with a star). */
function shape(source: string): string[] {
  return lexLean(source).tokens.map((t: Token) => `${t.kind}${t.reserved ? "*" : ""}:${t.text}`);
}

/** Every word outside comments and literals: what the banned-word rules get to see. */
function words(source: string): string[] {
  return lexLean(source)
    .tokens.filter((t: Token) => t.kind === "word")
    .map((t: Token) => t.text);
}

function problems(source: string): string[] {
  return lexLean(source).problems.map((p) => p.rule);
}

test("block comments nest", () => {
  assert.deepEqual(words("a /- x /- sorry -/ y -/ b"), ["a", "b"]);
  assert.deepEqual(words("a /- one -/ b /- two -/ c"), ["a", "b", "c"]);
});

test("the character after /- is stepped over, so /-/-/ is a whole comment", () => {
  // Checked on Lean 4.36.0: `def a := 1 /-/-/ + 2` parses as 1 + 2.
  assert.deepEqual(shape("1 /-/-/ + 2"), ["number:1", "symbol*:+", "number:2"]);
  // A lexer that counts `/-/-` as two openers believes the sorry below is still inside a comment.
  assert.deepEqual(words("x /-/- y -/ sorry -/"), ["x", "sorry"]);
});

test("a comment opener inside a comment only counts with both characters", () => {
  assert.deepEqual(words("a /- - / -/ b"), ["a", "b"]);
  assert.deepEqual(words("a /- --/ b"), ["a", "b"]);
  assert.deepEqual(words("a /- /-/ -/ still -/ b"), ["a", "b"]);
});

test("doc comments and module docs are comments, and they nest too", () => {
  assert.deepEqual(words("/-- sorry axiom -/ theorem t"), ["theorem", "t"]);
  assert.deepEqual(words("/-! sorry -/ def x"), ["def", "x"]);
  assert.deepEqual(words("/-- a /- b -/ sorry -/ def x"), ["def", "x"]);
  // Checked on Lean 4.36.0: a line comment marker does not hide the `/-` that follows it in a doc comment.
  assert.deepEqual(words("/-- -- /- x -/\n-/ def c"), ["def", "c"]);
  assert.deepEqual(lexLean("/-- d -/ def x").comments.map((c) => c.kind), ["doc"]);
});

test("line comments run to the end of the line", () => {
  assert.deepEqual(words("def x -- sorry\ndef y"), ["def", "x", "def", "y"]);
  assert.deepEqual(words("def x --"), ["def", "x"]);
});

test("a comment opener glued to a token is a comment only where Lean reads one", () => {
  assert.deepEqual(words("a--b\nc"), ["a", "c"]);
  assert.deepEqual(shape("a/-b-/+c"), ["word:a", "symbol*:+", "word:c"]);
  // `<-` is one token, so the second dash starts no comment. Checked on Lean 4.36.0.
  assert.deepEqual(shape("x <-- sorry"), ["word:x", "symbol*:<-", "symbol*:-", "word*:sorry"]);
  assert.deepEqual(shape("{ x //- sorry }"), ["symbol*:{", "word:x", "symbol*://", "symbol*:-", "word*:sorry", "symbol*:}"]);
});

test("comment openers inside string literals open nothing", () => {
  assert.deepEqual(words('def s := "--" theorem t := sorry'), ["def", "s", "theorem", "t", "sorry"]);
  assert.deepEqual(words('def s := "/-" theorem t := sorry -- -/'), ["def", "s", "theorem", "t", "sorry"]);
});

test("string escapes: an escaped quote does not end the string", () => {
  assert.deepEqual(words('"a\\"b sorry" x'), ["x"]);
  assert.deepEqual(words('"a\\\\" sorry'), ["sorry"]);
  const [s] = lexLean('"\\x41\\u0042\\n\\t\\\\"').tokens;
  assert.equal(s?.value, "AB\n\t\\");
});

test("string gaps: a backslash at the end of a line continues the string", () => {
  const src = '"abc\\\n   def" sorry';
  const tokens = lexLean(src).tokens;
  assert.equal(tokens[0]?.kind, "string");
  assert.equal(tokens[0]?.value, "abcdef");
  assert.deepEqual(words(src), ["sorry"]);
  // The same file with Windows line ends.
  assert.equal(lexLean('"abc\\\r\n   def" x').tokens[0]?.value, "abcdef");
});

test("raw strings: a backslash is no escape", () => {
  assert.deepEqual(words('r"\\" sorry -- "'), ["sorry"]);
  assert.deepEqual(words('r#"a "quoted" word"# sorry'), ["sorry"]);
  assert.deepEqual(words('r##"a"#b"## sorry'), ["sorry"]);
  assert.equal(lexLean('r#"a"b"#').tokens[0]?.value, 'a"b');
  // Only a token that starts with r is a raw string.
  assert.deepEqual(shape('xr"a"'), ["word:xr", "string:\"a\""]);
});

test("interpolated strings: the holes are code", () => {
  assert.deepEqual(words('s!"value = {(sorry : Nat)}"'), ["s!", "sorry", "Nat"]);
  assert.deepEqual(words('f!"{x}{y}"'), ["f!", "x", "y"]);
  // A string inside a hole may hold a closing brace. Checked on Lean 4.36.0.
  assert.deepEqual(shape('s!"a {b "c}" d} e"'), [
    "word*:s!",
    'string:"a {',
    "word:b",
    'string:"c}"',
    "word:d",
    'string:} e"',
  ]);
  assert.deepEqual(words('s!"a {s!"b {sorry} c"} d"'), ["s!", "s!", "sorry"]);
  assert.deepEqual(words('s!"a { { x := sorry }.x } b"'), ["s!", "x", "sorry", "x"]);
  assert.deepEqual(words('s!"a {x /- } sorry -/} b" y'), ["s!", "x", "y"]);
  assert.deepEqual(words('s!"a \\{sorry}" y'), ["s!", "y"]);
  assert.deepEqual(words('s! "a {sorry}"'), ["s!", "sorry"]);
});

test("a brace in a string that is not interpolated is reported, not guessed at", () => {
  const t = lexLean('def x := "a {b}"').tokens.at(-1);
  assert.equal(t?.kind, "string");
  assert.equal(t?.openBrace, true);
  assert.equal(lexLean('def x := "a b"').tokens.at(-1)?.openBrace, false);
  assert.equal(lexLean('def x := s!"a {b}"').tokens.some((k) => k.openBrace), false);
});

test("after a dot, s! is a field name and its string is a plain string", () => {
  // Checked on Lean 4.36.0: `(x).s!` reads `s!` as an identifier, so the sorry below is code.
  const src = '(x).s! "a{" ++ sorry ++ "}"';
  assert.deepEqual(words(src), ["x", "s!", "sorry"]);
  assert.equal(lexLean(src).tokens.filter((t) => t.openBrace).length, 1);
});

test("char literals against the prime in names", () => {
  assert.deepEqual(shape("'a' h' h'' x'.y"), ["char:'a'", "word:h'", "word:h''", "word:x'.y"]);
  assert.deepEqual(words("def c := '\"' theorem t := sorry -- \""), ["def", "c", "theorem", "t", "sorry"]);
  assert.deepEqual(shape("'\\'' '\\\\' '\\x41' ' '"), ["char:'\\''", "char:'\\\\'", "char:'\\x41'", "char:' '"]);
  assert.deepEqual(words("def sorry' : Nat := 0"), ["def", "sorry'", "Nat"]);
  // `]'` is one token of Lean's table, so the prime opens no char literal here.
  assert.deepEqual(shape("xs[i+1]'h"), ["word:xs", "symbol*:[", "word:i", "symbol*:+", "number:1", "symbol*:]'", "word:h"]);
});

test("guillemet names are single identifiers whatever they hold", () => {
  const src = 'def «x -- y /- " » : Nat := 1 theorem t := sorry';
  assert.deepEqual(words(src), ["def", '«x -- y /- " »', "Nat", "theorem", "t", "sorry"]);
  const [t] = lexLean("«debug».«skipKernelTC»").tokens;
  assert.deepEqual(t?.components, ["debug", "skipKernelTC"]);
  assert.equal(t?.quoted, true);
  assert.deepEqual(lexLean("_root_.sorryAx").tokens[0]?.components, ["_root_", "sorryAx"]);
  assert.deepEqual(lexLean("«a\nb».c").tokens[0]?.components, ["a\nb", "c"]);
});

test("keywords against identifiers: Lean reads the whole name first", () => {
  assert.deepEqual(shape("sorry sorry' sorry.foo x.sorry"), ["word*:sorry", "word:sorry'", "word:sorry.foo", "word:x.sorry"]);
  assert.deepEqual(shape("s!x at atx by? apply?"), ["word:s!x", "word*:at", "word:atx", "word*:by?", "word:apply?"]);
  assert.deepEqual(shape("#eval #evalx #[1]"), ["word*:#eval", "word*:#eval", "word:x", "symbol*:#[", "number:1", "symbol*:]"]);
  // A tactic name is no reserved word: `native_decide` is an identifier to the lexer.
  assert.deepEqual(shape("by native_decide"), ["word*:by", "word:native_decide"]);
  // In a tactic block a dot is a bullet and the next word is a keyword. Checked on Lean 4.36.0.
  assert.deepEqual(shape(".sorry"), ["symbol*:.", "word*:sorry"]);
});

test("numbers end where Lean ends them", () => {
  assert.deepEqual(shape("5sorry"), ["number:5", "word*:sorry"]);
  assert.deepEqual(shape("0x1Fg 0b101 0o17"), ["number:0x1F", "word:g", "number:0b101", "number:0o17"]);
  assert.deepEqual(shape("1.5e-3 1_000 2..3"), ["number:1.5e-3", "number:1_000", "number:2", "symbol*:..", "number:3"]);
  assert.deepEqual(shape("5#8"), ["number:5", "symbol*:#", "number:8"]);
});

test("after a dot a number is a field index, so `h.1.elim` is no broken float", () => {
  assert.deepEqual(shape("h.1.elim"), ["word:h", "symbol*:.", "number:1", "symbol*:.", "word:elim"]);
  assert.deepEqual(problems("h.1.elim (g x).2.symm goals_hold.1"), []);
});

test("name literals and the double backquote", () => {
  assert.deepEqual(shape("`foo.bar"), ["name:`foo.bar"]);
  assert.deepEqual(shape("``baz"), ["symbol*:`", "symbol*:`", "word:baz"]);
  assert.deepEqual(shape("`(tactic| decide)"), ["symbol*:`(tactic|", "word:decide", "symbol*:)"]);
});

test("positions are offsets into the source", () => {
  const src = "def  x := «a b»";
  for (const t of lexLean(src).tokens) assert.equal(src.slice(t.start, t.end), t.text);
  assert.deepEqual(
    lexLean(src).tokens.map((t) => t.start),
    [0, 5, 7, 10],
  );
});

test("input Lean cannot read is reported, never skipped in silence", () => {
  const unreadable = [
    "def x := 1 /- never closed",
    'def x := "never closed',
    "def x := «never closed",
    'def x := r#"never closed"',
    'def x := s!"a {b"',
    'def x := s!"a {b',
    'def x := "bad \\q escape"',
    "def x := 'ab'",
    "def x := 5else",
    "def x := 1_",
    "/-- never closed",
  ];
  for (const source of unreadable) {
    assert.ok(problems(source).includes("lexical"), `no problem reported for: ${source}`);
  }
  assert.deepEqual(problems('def x := "fine" ++ r"fine" ++ s!"{fine}" /- fine -/ -- fine'), []);
});

test("an unterminated comment hides nothing that comes before it", () => {
  assert.deepEqual(words("theorem t := sorry /- open"), ["theorem", "t", "sorry"]);
});

test("spellings that depend on which scoped notations are open are reported", () => {
  // `#'` is a token only inside `open BitVec`; elsewhere the prime starts a char literal.
  assert.ok(problems("x#'h").includes("ambiguous-token"));
  // `~m` is a token only with a hash map namespace open; elsewhere `msorry` would be one name.
  assert.deepEqual(problems("a ~msorry"), ["ambiguous-token"]);
  assert.deepEqual(problems('(x).r"a"'), ["ambiguous-token"]);
});

test("Windows line ends change nothing", () => {
  assert.deepEqual(words("def x -- sorry\r\ndef y\r\n"), ["def", "x", "def", "y"]);
  // Lean reads CRLF as LF, so a char literal can hold one.
  assert.deepEqual(shape("'\r\n' x"), ["char:'\r\n'", "word:x"]);
  assert.deepEqual(problems("'\r\n' x"), []);
});

test("tabs and no-break spaces: only Lean's four whitespace characters separate tokens", () => {
  assert.deepEqual(words("a\tb"), ["a", "b"]);
  // U+00A0 is no whitespace and no token to Lean; the words on both sides are still seen.
  assert.deepEqual(words("a sorry"), ["a", "sorry"]);
});
