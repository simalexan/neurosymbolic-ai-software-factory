import assert from "node:assert/strict";
import { test } from "node:test";
import { count, firstOf, notRun, oneLine, scrubber } from "../../src/gate/detail.ts";

test("oneLine collapses every run of blanks and control characters to one space and trims", () => {
  assert.equal(oneLine("  a\n\n  b\tc\r\nd  "), "a b c d");
  assert.equal(oneLine(`x${String.fromCharCode(0)}y${String.fromCharCode(27)}z`), "x y z");
  assert.equal(oneLine(""), "");
  assert.equal(oneLine("\n \n"), "");
  assert.equal(oneLine("Spec.Goals = fun x => Spec.Goal1 x ∧ Spec.Goal2 x"), "Spec.Goals = fun x => Spec.Goal1 x ∧ Spec.Goal2 x");
});

test("oneLine cuts by characters, not by code units, and marks the cut", () => {
  assert.equal(oneLine("abcdef", 4), "abc…");
  assert.equal(oneLine("abcd", 4), "abcd");
  assert.equal([...oneLine("∧".repeat(50), 10)].length, 10);
  assert.equal([...oneLine("𝔸".repeat(50), 10)].length, 10);
});

test("the scrubber replaces every known folder, the longest first", () => {
  const scrub = scrubber([
    { path: "/Users/someone", word: "<home>" },
    { path: "/Users/someone/.elan", word: "<elan>" },
    { path: "/Users/someone/.elan/toolchains/t", word: "<toolchain>" },
    { path: "/private/tmp/lean-factory/build/gate-AbC123", word: "<tree>" },
    { path: "", word: "<empty>" },
  ]);
  assert.equal(
    scrub("LEAN_PATH=/private/tmp/lean-factory/build/gate-AbC123/ws/lib /Users/someone/.elan/toolchains/t/bin/lean /Users/someone/.elan/bin /Users/someone/x"),
    "LEAN_PATH=<tree>/ws/lib <toolchain>/bin/lean <elan>/bin <home>/x",
  );
  assert.equal(scrub("nothing to hide"), "nothing to hide");
});

test("counts, first problems and unrun checks read the same every time", () => {
  assert.equal(count(1, "file"), "1 file");
  assert.equal(count(3, "file"), "3 files");
  assert.equal(count(2, "switch", "switches"), "2 switches");
  assert.equal(firstOf(["only one"]), "only one");
  assert.equal(firstOf(["first", "second", "third"]), "3 problems; first: first");
  assert.equal(notRun(["scan"]), "not run: scan failed");
  assert.equal(notRun(["toolchain", "kit"]), "not run: toolchain, kit failed");
});

test("oneLine writes every character that hides or reorders text, and every C1 control, as an escape", () => {
  // A Lean error quotes the string literal of a file: a right-to-left override in it would turn the gate's own line around.
  const quoted = `Type mismatch "ok ${String.fromCodePoint(0x202e)}works${String.fromCodePoint(0x202c)} ${String.fromCodePoint(0x200b)}"`;
  assert.equal(oneLine(quoted), 'Type mismatch "ok \\u{202e}works\\u{202c} \\u{200b}"');
  for (const point of [0x00ad, 0x200b, 0x202a, 0x202e, 0x2060, 0x2064, 0x2066, 0x2069, 0xfeff, 0x80, 0x9b, 0x9f]) {
    assert.equal(oneLine(`a${String.fromCodePoint(point)}b`), `a\\u{${point.toString(16)}}b`, point.toString(16));
  }
  // The joiners and the direction marks that ordinary Persian, Arabic and Hebrew text needs stay as they are.
  for (const point of [0x200c, 0x200d, 0x200e, 0x200f]) assert.equal(oneLine(`a${String.fromCodePoint(point)}b`), `a${String.fromCodePoint(point)}b`);
  // A line break stays a blank, as before.
  assert.equal(oneLine(`a${String.fromCodePoint(0x85)}b${String.fromCodePoint(0x2028)}c`), "a b c");
});
