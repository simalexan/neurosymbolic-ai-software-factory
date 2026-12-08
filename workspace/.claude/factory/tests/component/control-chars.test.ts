import assert from "node:assert/strict";
import { test } from "node:test";
import { hasControlCharacter, printable } from "../../src/component/control-chars.ts";
import { parseGoalsMd } from "../../src/spec/sentences.ts";

const char = (code: number): string => String.fromCodePoint(code);

test("ordinary text in any script passes", () => {
  for (const text of ["The bell rings at most once.", `caf${char(0xe9)}`, `${char(0x4e2d)}${char(0x6587)}`, `${char(0x645)}${char(0x6cc)}${char(0x200c)}${char(0x62e)}`, `a${char(0xa0)}b`, `${char(0x1f514)} rings`]) {
    assert.equal(hasControlCharacter(text), false, printable(text));
  }
});

test("control characters and characters that hide or reorder text are found", () => {
  const hidden = [0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x1f, 0x7f, 0xad, 0x200b, 0x2028, 0x2029, 0x202a, 0x202d, 0x202e, 0x2060, 0x2066, 0x2069, 0xfeff];
  for (const code of hidden) assert.equal(hasControlCharacter(`a${char(code)}b`), true, code.toString(16));
});

test("a sentence that shows one thing and holds another is refused in goals.md", () => {
  // Right-to-left override: on screen the tail of the sentence reads reversed.
  const spoofed = `1. The bell never ${char(0x202e)}sgnir${char(0x202c)}.\n`;
  assert.deepEqual(parseGoalsMd(spoofed).problems, ["line 1: the sentence holds a tab, another control character or an invisible character", "no goal line found"]);
});

test("printable writes everything outside printable ASCII as an escape, on one line", () => {
  assert.equal(printable("plain text ~"), "plain text ~");
  assert.equal(printable(`a${char(0xe9)}${char(0x2028)}${char(0x202e)}${char(0x1f514)}\n\tb`), "a\\u{e9}\\u{2028}\\u{202e}\\u{1f514}\\u{a}\\u{9}b");
  assert.equal(/^[\x20-\x7e]*$/.test(printable(`${char(0)}${char(0x7f)}${char(0xffff)}`)), true);
});
