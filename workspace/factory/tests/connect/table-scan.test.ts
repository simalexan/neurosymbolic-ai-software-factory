// Where the table generator meets the scan part (src/scan). Kept in a file of its own: these
// tests read another part's data, so a failure here says the two parts have drifted, not that the
// generator is wrong.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GENERATED_WORDS, LEAN_WORDS, RESERVED_TYPE_NAMES, reservedTypeProblem, reservedWordProblem, SCAN_WORDS } from "../../src/connect/reserved-names.ts";
import { parseTable } from "../../src/connect/table-format.ts";
import { renderTableLean } from "../../src/connect/table-lean.ts";
import { classOfComponentFile } from "../../src/scan/file-class.ts";
import { LEAN_TOKENS } from "../../src/scan/lean-tokens.ts";
import { BANNED_NAME_PARTS, BANNED_WORDS } from "../../src/scan/rules.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import { bellTableJson } from "./helpers.ts";

const WORD_NAME = /^[a-z][A-Za-z0-9]*$/;
const TYPE_NAME = /^[A-Z][A-Za-z0-9]*$/;

test("every Lean token that has the shape of a column or value name is a reserved word, and no other word is on that list", () => {
  const tokens = LEAN_TOKENS.filter((token) => WORD_NAME.test(token)).sort();
  assert.deepEqual([...LEAN_WORDS].sort(), tokens);
  assert.equal(tokens.length, 100);
});

test("every Lean token that has the shape of an enum name is a reserved type name", () => {
  for (const token of LEAN_TOKENS.filter((candidate) => TYPE_NAME.test(candidate))) assert.equal(RESERVED_TYPE_NAMES.has(token), true, token);
});

test("every identifier the scan refuses outright is refused as a column or value name", () => {
  const banned = [...BANNED_WORDS.keys(), ...BANNED_NAME_PARTS.keys(), "native"].filter((word) => WORD_NAME.test(word));
  assert.equal(banned.includes("stop"), true);
  for (const word of banned) assert.notEqual(reservedWordProblem(word), null, word);
});

test("the three lists do not overlap, and ordinary names are free", () => {
  for (const word of GENERATED_WORDS) assert.equal(LEAN_WORDS.has(word) || SCAN_WORDS.has(word), false, word);
  for (const word of SCAN_WORDS) assert.equal(LEAN_WORDS.has(word), false, word);
  for (const word of ["press", "state", "next", "action", "type", "value", "default", "input", "output", "rows", "fallback", "true", "false", "none", "id"]) {
    assert.equal(reservedWordProblem(word), null, word);
  }
  for (const name of ["Call", "State", "Action", "Table", "Rows", "Option", "Fallback"]) assert.equal(reservedTypeProblem(name), null, name);
});

test("the generated Table.lean holds nothing the scan refuses in a file an agent may write", () => {
  const parsed = parseTable(bellTableJson());
  assert.ok(parsed.ok);
  assert.deepEqual(scanLean(renderTableLean(parsed.value), "written"), []);
});

test("Table.lean is scanned as a written file, because the certificate class knows no type declaration", () => {
  assert.equal(classOfComponentFile("Table.lean"), "written");
  assert.equal(classOfComponentFile("components/bell/Table.lean"), "written");
  // Why not `generated`: that class is cut for certificate files. This is the whole of the
  // disagreement, four keywords, and each of them declares one of the table's types.
  const parsed = parseTable(bellTableJson());
  assert.ok(parsed.ok);
  const findings = scanLean(renderTableLean(parsed.value), "generated");
  assert.equal(findings.length > 0, true);
  for (const finding of findings) {
    assert.equal(finding.rule, "certificate-shape", finding.message);
    assert.equal(["inductive", "structure", "where", "deriving"].includes(finding.text), true, finding.text);
  }
});
