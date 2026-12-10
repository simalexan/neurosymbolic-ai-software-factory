import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "../../src/scan/strip-comments.ts";
import { lexLean } from "../../src/scan/lexer.ts";

const FIXTURES = join(import.meta.dirname, "fixtures");

function fixture(path: string): string {
  return readFileSync(join(FIXTURES, path), "utf8");
}

function lineCount(text: string): number {
  return text.split("\n").length;
}

/** Every token with its line and column: what "code untouched" means. */
function placedTokens(source: string): string[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === "\n") starts.push(i + 1);
  return lexLean(source).tokens.map((t) => {
    let line = starts.length - 1;
    while ((starts[line] ?? 0) > t.start) line -= 1;
    return `${line + 1}:${t.start - (starts[line] ?? 0)}:${t.text}`;
  });
}

test("line, block and doc comments are removed and the line count stays", () => {
  const source = ["/-- Goal 1: the bell rings once. -/", "def Goal1 : Prop := -- trailing words", "  True /- inline -/ ∧ True", "/-! module", "doc -/", "end"].join("\n");
  const stripped = stripComments(source);
  assert.equal(stripped, ["", "def Goal1 : Prop :=", `  True ${" ".repeat("/- inline -/".length)} ∧ True`, "", "", "end"].join("\n"));
  assert.equal(lineCount(stripped), lineCount(source));
});

test("the person's sentence is gone from the frozen skeleton, the code is not", () => {
  const source = fixture("honest/bell/Spec.lean");
  const stripped = stripComments(source);
  assert.equal(lineCount(stripped), lineCount(source));
  for (const wording of ["Goal 1:", "Sub-goal 2:", "Assumption:", "rings at most once", "PLACEHOLDER", "/--", "-/"]) {
    assert.equal(stripped.includes(wording), false, `still contains: ${wording}`);
  }
  assert.ok(stripped.includes("def Goal1 (h : Handler) : Prop :="));
  assert.ok(stripped.includes("  ∀ w : World, h.rings w.calls ≤ 1"));
  assert.deepEqual(placedTokens(stripped), placedTokens(source));
  assert.deepEqual(lexLean(stripped).comments, []);
});

test("every token keeps its line and column in every fixture file", () => {
  const files = [
    "lexical/edge-cases.lean",
    "cheats/L01_lexical_edge_cases.lean",
    "cheats/A08_private_axiom_lookalike.lean",
    "cheats/G02_guard_msgs.lean",
    "honest/bell/Bridge.lean",
    "honest/bell/Impl.lean",
    "honest/certs/NeverCert.lean",
  ];
  for (const file of files) {
    const source = fixture(file);
    const stripped = stripComments(source);
    assert.deepEqual(placedTokens(stripped), placedTokens(source), file);
    assert.deepEqual(lexLean(stripped).comments, [], file);
    assert.equal(lineCount(stripped), lineCount(source), file);
  }
});

test("comment markers inside strings, chars and guillemet names are code and stay", () => {
  const source = 'def s := "-- not a comment /- nor this -/" ++ r"--" ++ «a -- b» ++ \'-\' -- gone';
  assert.equal(stripComments(source), 'def s := "-- not a comment /- nor this -/" ++ r"--" ++ «a -- b» ++ \'-\'');
});

test("comments inside interpolation holes are removed, the string text is not", () => {
  assert.equal(stripComments('s!"keep -- this {x /- drop -/} and this"'), 's!"keep -- this {x           } and this"');
});

test("a nested block comment is removed whole", () => {
  assert.equal(stripComments("a /- x /- y -/ z -/ b"), "a                   b");
  // The planted trap: after `/-/` Lean does not see a second opener, so `b` is code.
  assert.equal(stripComments("a /-/- x -/ b"), "a           b");
});

test("removing a comment never glues two tokens together", () => {
  assert.equal(stripComments("a/-x-/b"), "a     b");
});

test("an unterminated comment is removed to the end of the file", () => {
  assert.equal(stripComments("def x := 1\n/- the person's words\nmore words"), "def x := 1\n\n");
});

test("Windows line ends survive", () => {
  assert.equal(stripComments("def x := 1 -- c\r\n/- a\r\nb -/\r\ndef y := 2\r\n"), "def x := 1\r\n\r\n\r\ndef y := 2\r\n");
});

test("a file without comments comes back byte for byte", () => {
  const source = "def x :=\n  1   \n\n";
  assert.equal(stripComments(source), source);
});

test("trailing spaces inside a multi-line string are kept", () => {
  const source = 'def s := "two  \n  lines" -- c';
  assert.equal(stripComments(source), 'def s := "two  \n  lines"');
});
