// The differential test of the lexer: Lean's own parser reads every fixture file, and each leaf of
// its syntax trees must be a token of the scan's lexer, at the same place and of a matching kind.
// For files Lean parses without an error the reverse must hold too. This is what backs the claim
// that the scan reads comments, strings and names the way Lean does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "../../../src/util/paths.ts";
import { lexLean } from "../../../src/scan/lexer.ts";
import type { LexResult, Token } from "../../../src/scan/lexer.ts";
import { LEAN_TOKENS } from "../../../src/scan/lean-tokens.ts";
import { byteOffsets, runLeanScript } from "./lean-script.ts";

const FIXTURES = join(import.meta.dirname, "..", "..", "scan", "fixtures");
const FILES = [...listFiles(FIXTURES, "cheats"), ...listFiles(FIXTURES, "honest"), ...listFiles(FIXTURES, "lexical")].filter((f) => f.endsWith(".lean"));
const RESERVED = new Set(LEAN_TOKENS);

type Leaf = { readonly k: string; readonly s: number; readonly e: number; readonly t: string };
type Parsed = { errors: number; readonly leaves: Leaf[] };

function parseOracle(output: string): Parsed[] {
  const files: Parsed[] = [];
  for (const line of output.split("\n")) {
    if (line === "") continue;
    const o = JSON.parse(line) as { file: number; path?: string; errors?: number; error?: string } & Partial<Leaf>;
    if (o.path !== undefined) files[o.file] = { errors: o.errors ?? 0, leaves: [] };
    else if (o.k !== undefined && o.s !== undefined && o.e !== undefined) files[o.file]?.leaves.push({ k: o.k, s: o.s, e: o.e, t: o.t ?? "" });
  }
  return files;
}

function kindsFor(leaf: Leaf): readonly Token["kind"][] {
  if (leaf.k === "atom") return ["word", "symbol"];
  if (leaf.k === "ident") return ["word"];
  if (leaf.k === "lit:str" || leaf.k === "lit:interpolatedStrLitKind") return ["string"];
  if (leaf.k === "lit:char") return ["char"];
  if (leaf.k === "lit:name") return ["name"];
  return ["number"];
}

/** The differences between Lean's reading of one file and the lexer's, as text; empty when they agree. */
function differences(source: string, parsed: Parsed, lex: (source: string) => LexResult = lexLean): string[] {
  const bytes = byteOffsets(source);
  const lexed = lex(source);
  const mine = new Map<string, Token>();
  for (const token of lexed.tokens) mine.set(`${bytes[token.start]}-${bytes[token.end]}`, token);
  const docs = lexed.comments.filter((c) => c.kind === "doc").map((c) => [bytes[c.start] ?? -1, bytes[c.end] ?? -1] as const);
  const out: string[] = [];
  const seen = new Set<string>();
  let lastEnd = 0;
  for (const leaf of parsed.leaves) {
    if (leaf.s === leaf.e) continue;
    lastEnd = Math.max(lastEnd, leaf.e);
    const key = `${leaf.s}-${leaf.e}`;
    if (leaf.k === "atom" && (leaf.t === "/--" || leaf.t === "/-!")) {
      if (!docs.some(([start]) => start === leaf.s)) out.push(`Lean opens a doc comment at ${leaf.s}, the lexer does not`);
      continue;
    }
    if (leaf.k.startsWith("lit:Lean.Parser.Command.")) {
      if (!docs.some(([start, end]) => start <= leaf.s && leaf.e <= end)) out.push(`doc comment text ${key} is outside the lexer's doc comments`);
      continue;
    }
    seen.add(key);
    const token = mine.get(key);
    if (token === undefined) {
      out.push(`Lean reads ${leaf.k} ${JSON.stringify(leaf.t)} at ${key}, the lexer has no token there`);
    } else if (!kindsFor(leaf).includes(token.kind)) {
      out.push(`Lean reads ${leaf.k} at ${key}, the lexer reads ${token.kind} ${JSON.stringify(token.text)}`);
    } else if (leaf.k === "atom" && RESERVED.has(leaf.t) && !token.reserved) {
      // The dangerous direction: a keyword that the scan would take for a name.
      out.push(`Lean reads the keyword ${JSON.stringify(leaf.t)} at ${key}, the lexer reads a name`);
    }
  }
  if (parsed.errors === 0) {
    // `#exit` ends Lean's reading; the lexer goes on, which only adds findings.
    for (const [key, token] of mine) {
      if (!seen.has(key) && (bytes[token.start] ?? 0) < lastEnd) out.push(`the lexer reads ${token.kind} ${JSON.stringify(token.text)} at ${key}, Lean has no leaf there`);
    }
  }
  return out;
}

const PARSED = parseOracle(runLeanScript("Oracle.lean", FILES.map((f) => join(FIXTURES, f))));

test("the oracle read every fixture file, most of them without a parse error", () => {
  assert.equal(PARSED.length, FILES.length);
  assert.ok(FILES.length >= 72);
  const clean = PARSED.filter((p) => p.errors === 0).length;
  // Files that declare their own syntax cannot be parsed without elaborating them.
  assert.ok(clean >= FILES.length - 6, `${clean} of ${FILES.length} files parsed cleanly`);
  for (const p of PARSED) assert.ok(p.leaves.length > 0);
});

test("the lexical edge cases and the honest files are among the files parsed without error", () => {
  FILES.forEach((file, index) => {
    if (file.startsWith("honest/") || file.startsWith("lexical/") || file === "cheats/L01_lexical_edge_cases.lean" || file === "cheats/L02_string_hole_skipKernelTC.lean") {
      assert.equal(PARSED[index]?.errors, 0, file);
    }
  });
});

for (const [index, file] of FILES.entries()) {
  test(`lexer agrees with Lean's parser on ${file}`, () => {
    const parsed = PARSED[index];
    assert.ok(parsed !== undefined);
    assert.deepEqual(differences(readFileSync(join(FIXTURES, file), "utf8"), parsed), []);
  });
}

test("the comparison is not vacuous: a lexer that loses the code after `/-/- x -/` is caught", () => {
  // In `def b := 1 /-/- x -/ + 3` Lean closes the comment at the first `-/`. A lexer that counts
  // `/-/-` as two openers reads `+ 3` as comment text. Dropping those two tokens from the real
  // lexer's output stands in for that lexer, and the comparison must then report both.
  const file = "lexical/edge-cases.lean";
  const parsed = PARSED[FILES.indexOf(file)];
  assert.ok(parsed !== undefined);
  const source = readFileSync(join(FIXTURES, file), "utf8");
  const hidden = source.indexOf("+ 3", source.indexOf("/-/- x -/"));
  assert.ok(hidden > 0);
  const losing = (text: string): LexResult => {
    const lexed = lexLean(text);
    return { ...lexed, tokens: lexed.tokens.filter((t) => t.start < hidden || t.start >= hidden + 3) };
  };
  const found = differences(source, parsed, losing);
  assert.equal(found.length, 2);
  for (const line of found) assert.match(line, /the lexer has no token there$/);
});
