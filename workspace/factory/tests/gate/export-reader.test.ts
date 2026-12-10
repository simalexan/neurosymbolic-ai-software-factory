import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { linesOfFile, readExport, summarizeExport } from "../../src/gate/export-reader.ts";

// The shape of a `leanexport` file of Lean 4.36.0: keys sorted, names by index, one record per declaration.
const EXPORT = [
  '{"meta":{"exporter":{"name":"lean4export","version":"3.1.0"},"format":{"version":"3.1.0"},"lean":{"githash":"611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9","version":"4.36.0"}}}',
  '{"in":1,"str":{"pre":0,"str":"Spec"}}',
  '{"in":2,"str":{"pre":1,"str":"Goal1"}}',
  '{"il":1,"succ":0}',
  '{"ie":0,"sort":1}',
  '{"def":{"all":[2],"hints":"abbrev","levelParams":[],"name":2,"safety":"safe","type":0,"value":0}}',
  '{"in":3,"str":{"pre":0,"str":"propext"}}',
  '{"axiom":{"isUnsafe":false,"levelParams":[],"name":3,"type":0}}',
  '{"in":4,"str":{"pre":0,"str":"Verdict"}}',
  '{"in":5,"str":{"pre":4,"str":"goal1"}}',
  '{"const":{"name":2,"us":[]},"ie":1}',
  '{"thm":{"all":[5],"levelParams":[],"name":5,"type":1,"value":0}}',
  '{"in":6,"str":{"pre":5,"str":"_proof_1"}}',
  '{"in":7,"num":{"i":3,"pre":6}}',
  '{"thm":{"all":[7],"levelParams":[],"name":7,"type":1,"value":0}}',
  '{"inductive":{"ctors":[],"recs":[],"types":[]}}',
];

test("the summary names the Lean that wrote the export, its theorems and its axioms", () => {
  const summary = summarizeExport(EXPORT);
  assert.equal("problem" in summary, false);
  if ("problem" in summary) return;
  assert.equal(summary.githash, "611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9");
  assert.equal(summary.leanVersion, "4.36.0");
  assert.equal(summary.records, 5);
  assert.deepEqual([...summary.theorems].sort(), ["Verdict.goal1", "Verdict.goal1._proof_1.3"]);
  assert.deepEqual(summary.axioms, ["propext"]);
});

test("an empty export declares nothing: the kernels would accept it, the gate would miss every theorem", () => {
  const summary = summarizeExport([]);
  assert.deepEqual(summary, { githash: null, leanVersion: null, records: 0, theorems: new Set(), axioms: [] });
});

test("planted: a theorem line whose text only mentions a name is not that theorem", () => {
  const lines = ['{"in":1,"str":{"pre":0,"str":"Verdict.goals_hold"}}', '{"ie":0,"strVal":"{\\"thm\\":{\\"name\\":1}}"}'];
  const summary = summarizeExport(lines);
  assert.equal("problem" in summary ? -1 : summary.theorems.size, 0);
});

test("planted: a broken line where a name or a declaration should be is a problem, not a skip", () => {
  assert.deepEqual(summarizeExport(['{"in":1,"str":{"pre":0,"str":"Spec"}', '{"thm":{"name":1}}']), { problem: "line 1 of the export is not JSON" });
  assert.deepEqual(summarizeExport(['{"thm":{"all":[],"levelParams":[],"name":9,"type":0,"value":0}}']), { problem: "line 1 of the export declares a constant whose name was not written before it" });
  assert.deepEqual(summarizeExport(['{"in":4,"str":{"pre":3,"str":"x"}}']), { problem: "line 1 of the export is not a name the gate can read" });
});

test("a file is read line by line, with or without a final newline, across the reader's pieces", () => {
  const dir = mkdtempSync(join(tmpdir(), "factory-export-"));
  try {
    const file = join(dir, "export.ndjson");
    writeFileSync(file, `${EXPORT.join("\n")}\n`);
    assert.deepEqual([...linesOfFile(file)], EXPORT);
    writeFileSync(file, EXPORT.join("\n"));
    assert.deepEqual([...linesOfFile(file)], EXPORT);
    // Longer than one piece of the reader (1 MiB), with a character of several bytes at every position.
    const long = `{"ie":0,"strVal":"${"∧".repeat(600_000)}"}`;
    writeFileSync(file, `${long}\n${EXPORT.join("\n")}\n`);
    assert.deepEqual([...linesOfFile(file)], [long, ...EXPORT]);
    const summary = readExport(file);
    assert.equal("problem" in summary ? "" : [...summary.theorems].sort().join(","), "Verdict.goal1,Verdict.goal1._proof_1.3");
    assert.deepEqual(readExport(join(dir, "missing.ndjson")), { problem: "the export file cannot be read" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
