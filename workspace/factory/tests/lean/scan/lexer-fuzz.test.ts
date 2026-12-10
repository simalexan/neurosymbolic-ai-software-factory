// A fuzz of the lexer against Lean's own `tokenFn`: random strings built from the pieces that make
// lexing hard (comment openers, quotes, backslashes, primes, guillemets, dots, digits) go through
// both, and every token Lean reads must be read by the lexer at the same place.
// The sample set is fixed by a seed, so the test is the same on every run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lexLean } from "../../../src/scan/lexer.ts";
import { byteOffsets, runLeanScript } from "./lean-script.ts";

const PIECES = [
  ...[" ", " ", " ", "\n", "\t"],
  ...["-", "-", "/", "/", "--", "/-", "-/", "/-/", "/-/-", "-/-", "/-/-/", "/- ", " -/", "--/", "/-x"],
  ...['"', '"', "'", "'", "\\", '\\"', "\\n", "\\\n", "\\x4", "\\u00e9", 'r"', 'r#"', '"#', "r", "#"],
  ...["«", "»", ".", ".", "..", "...", "|>.", "x.1", "x.y", "h'", "!", "?", "_", "`"],
  ...["a", "s", "f", "x", "e", "E", "m", "λ", "α", "ₚ", "𝒜", "·"],
  ...["0", "1", "9", "0x", "0b", "1e", "1.", "0_", "1_0", "e-", "e+"],
  ...["(", ")", "[", "]", "{", "}", "+", "<", ">", "=", ":", ",", "~", "@", "|", "%", "$", "<-", "]'", "×'"],
  ...["sorry", "s!", "f!", "at", "end", "by", "Type", "#eval", "date(", "~m", "#'"],
];
const SAMPLES = 30_000;

/** mulberry32: a small generator with a fixed sequence per seed. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * True when the sample holds a place that Lean's parser reads without `tokenFn`: a doc comment, a
 * doubled backquote, a name or number glued to a dot, an interpolated string. The lexer follows the
 * parser there, and tests/lean/scan/lexer-oracle.test.ts covers those places with real files.
 */
function parserDecides(sample: string): boolean {
  if (sample.includes("/--") || sample.includes("/-!") || sample.includes("``")) return true;
  const tokens = lexLean(sample).tokens;
  return tokens.some((token, i) => {
    const before = tokens[i - 1];
    const afterDot = before !== undefined && before.end === token.start && before.kind === "symbol" && (before.text === "." || before.text === "|>.");
    return token.form === "interpolated" || (afterDot && (token.kind === "word" || token.kind === "number"));
  });
}

function samples(): string[] {
  const random = generator(20261208);
  const out: string[] = [];
  while (out.length < SAMPLES) {
    const pieces = 1 + Math.floor(random() * 14);
    let sample = "";
    for (let i = 0; i < pieces; i += 1) sample += PIECES[Math.floor(random() * PIECES.length)] ?? "";
    if (!parserDecides(sample)) out.push(sample);
  }
  return out;
}

type Answer = { readonly tokens: readonly (readonly [number, number])[]; readonly error: number | null };

function askLean(all: readonly string[]): Answer[] {
  const dir = mkdtempSync(join(tmpdir(), "factory-scan-fuzz-"));
  try {
    const file = join(dir, "samples.jsonl");
    writeFileSync(file, `${all.map((s) => JSON.stringify(s)).join("\n")}\n`);
    return runLeanScript("Tokens.lean", [file])
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Answer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ALL = samples();
const ANSWERS = askLean(ALL);

test("the sample set is the fixed one and it is not tame", () => {
  assert.equal(ALL.length, SAMPLES);
  assert.equal(ANSWERS.length, SAMPLES);
  const holding = (needle: string): number => ALL.filter((s) => s.includes(needle)).length;
  // The constructs a lexer gets wrong, each in hundreds of samples.
  for (const needle of ["/-/-", "--", '"', "'", "\\", "«", 'r"', "0x", "1."]) assert.ok(holding(needle) > 500, `${needle}: ${holding(needle)}`);
  // Many samples are whole in Lean's eyes, so the comparison reaches their last token.
  assert.ok(ANSWERS.filter((a) => a.error === null).length > 8000);
  assert.ok(ANSWERS.reduce((n, a) => n + a.tokens.length, 0) > 60_000);
});

test("every token Lean's tokenFn reads, the lexer reads at the same place", () => {
  const differences: string[] = [];
  ALL.forEach((sample, k) => {
    const answer = ANSWERS[k];
    if (answer === undefined) return;
    const bytes = byteOffsets(sample);
    const lexed = lexLean(sample);
    const mine = lexed.tokens.map((t) => `${bytes[t.start]}-${bytes[t.end]}`);
    const lean = answer.tokens.map(([start, end]) => `${start}-${end}`);
    // Up to Lean's first error the two must agree token by token.
    if (lean.some((span, i) => mine[i] !== span)) differences.push(`${JSON.stringify(sample)}: Lean ${lean.join(" ")} lexer ${mine.join(" ")}`);
    if (answer.error !== null) return;
    // Lean read the sample to its end: the lexer may not see more tokens, nor report input Lean accepts.
    if (mine.length !== lean.length) differences.push(`${JSON.stringify(sample)}: Lean read ${lean.length} tokens, the lexer ${mine.length}`);
    if (lexed.problems.some((p) => p.rule === "lexical")) differences.push(`${JSON.stringify(sample)}: Lean accepts it, the lexer reports a lexical problem`);
  });
  assert.deepEqual(differences.slice(0, 10), []);
});
