// evidence.json has one byte form, and the reader accepts nothing else.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseEvidenceFile, readEvidenceFile, renderEvidenceFile } from "../../src/evidence/evidence-file.ts";
import type { EvidenceFile } from "../../src/types.ts";
import { withTempDir } from "./helpers.ts";

const FILE: EvidenceFile = {
  component: "bell",
  answers: [
    { question: "Q1", without: null, answer: "no", states: 6, transitions: 18, trace: null, certificate: "Certs/Q1_all.lean" },
    { question: "Q1", without: "once", answer: "yes", states: null, transitions: null, trace: ["Model.Event.press", "Model.Event.ring", "Model.Event.ring"], certificate: "Certs/Q1_once.lean" },
  ],
};

const TEXT =
  '{"answers":[{"answer":"no","certificate":"Certs/Q1_all.lean","question":"Q1","states":6,"trace":null,"transitions":18,"without":null},' +
  '{"answer":"yes","certificate":"Certs/Q1_once.lean","question":"Q1","states":null,"trace":["Model.Event.press","Model.Event.ring","Model.Event.ring"],"transitions":null,"without":"once"}],"component":"bell"}\n';

function refused(text: string): string {
  const parsed = parseEvidenceFile(text);
  assert.equal(parsed.ok, false, text);
  return parsed.ok ? "" : parsed.problems.join("\n");
}

test("the file is canonical JSON with a final newline, and reads back as what was written", () => {
  assert.equal(renderEvidenceFile(FILE), TEXT);
  assert.deepEqual(parseEvidenceFile(TEXT), { ok: true, value: FILE });
});

test("a missing file is no evidence, not an error", async () => {
  await withTempDir((dir) => {
    assert.deepEqual(readEvidenceFile(dir), { ok: true, value: null });
    writeFileSync(join(dir, "evidence.json"), TEXT);
    assert.deepEqual(readEvidenceFile(dir), { ok: true, value: FILE });
  });
});

test("planted: any other byte form is refused", () => {
  assert.match(refused(TEXT.slice(0, -1)), /not in the form the search tool writes/);
  assert.match(refused(`${TEXT}\n`), /not in the form the search tool writes/);
  assert.match(refused(JSON.stringify(FILE, null, 2)), /not in the form the search tool writes/);
  assert.match(refused(TEXT.replace('"component":"bell"', '"component":"bell","verdict":"green"')), /not in the form the search tool writes/);
  assert.match(refused(TEXT.replace('"component":"bell"', '"component":"x","component":"bell"')), /not in the form the search tool writes/);
  assert.match(refused(TEXT.replace('"states":6', '"proven":true,"states":6')), /not in the form the search tool writes/);
  assert.match(refused("not json"), /is not JSON/);
});

test("planted: an answer of the wrong shape is refused and named", () => {
  assert.match(refused(TEXT.replace('"answer":"no"', '"answer":"proven"')), /answers\[0\] is not an answer/);
  assert.match(refused(TEXT.replace('"states":6', '"states":-1')), /answers\[0\] is not an answer/);
  assert.match(refused(TEXT.replace('"states":6', '"states":null')), /answers\[0\] is not an answer/);
  assert.match(refused(TEXT.replace('"trace":["Model.Event.press","Model.Event.ring","Model.Event.ring"]', '"trace":null')), /answers\[1\] is not an answer/);
  assert.match(refused(TEXT.replace('"without":"once"', '"without":7')), /answers\[1\] is not an answer/);
  assert.match(refused('{"answers":{},"component":"bell"}\n'), /must hold a component name and a list of answers/);
  assert.match(refused("[]\n"), /must hold a component name and a list of answers/);
});
