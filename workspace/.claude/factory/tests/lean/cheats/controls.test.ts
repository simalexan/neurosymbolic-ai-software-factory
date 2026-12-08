// The controls of the cheat suite. Every other file asserts red; a suite that is red for the
// wrong reason (a broken copy, a gate that cannot run here, a harness that fails everything)
// would pass all of them. These tests are what rules that out.
//
// - The shipped sample, copied the way every case copies it and left alone, is GREEN on the
//   proof gate, on the evidence gate and on the connect gate.
// - With the scan taken out (no-scan.ts) the same copy gives the same verdict, byte for byte. So
//   the swap takes out the scan and nothing else, and a red verdict "behind the scan" in another
//   file is red because of the cheat.
// - The table in classes.ts names every test file of this folder, and no case id twice.
import assert from "node:assert/strict";
import { readdirSync, rmSync } from "node:fs";
import { after, test } from "node:test";
import { CLASSES } from "./classes.ts";
import { freshCopy, openSuite, runGate } from "./harness.ts";

const suiteRoot = openSuite();
after(() => rmSync(suiteRoot, { recursive: true, force: true }));

// Started together; each test waits for the runs it reads.
const proofPlace = freshCopy(suiteRoot, "control-proof");
const evidencePlace = freshCopy(suiteRoot, "control-evidence");
const connectPlace = freshCopy(suiteRoot, "control-connect");
const proof = runGate("proof", proofPlace.caseRoot, "real");
const evidence = runGate("evidence", evidencePlace.caseRoot, "real");
const proofBehind = proof.then(() => runGate("proof", proofPlace.caseRoot, "behind", { noScan: true }));
const evidenceBehind = evidence.then(() => runGate("evidence", evidencePlace.caseRoot, "behind", { noScan: true }));
const connect = runGate("connect", connectPlace.caseRoot, "real");
const connectBehind = connect.then(() => runGate("connect", connectPlace.caseRoot, "behind", { noScan: true }));
// A rejection is reported by the test that awaits it, not as an unhandled one.
for (const run of [proof, evidence, proofBehind, evidenceBehind, connect, connectBehind]) run.catch(() => undefined);

test("control: the proof gate is green on an untouched copy of the sample", async () => {
  const run = await proof;
  assert.equal(run.code, 0, run.stdout);
  assert.equal(run.verdict.verdict, "green");
  assert.equal(run.stdout.endsWith("VERDICT green\n"), true);
  assert.deepEqual(run.failing, []);
  assert.deepEqual(run.verdict.goals, [
    { id: 1, status: "proven" },
    { id: 2, status: "proven" },
  ]);
  assert.deepEqual(run.verdict.wrong, [
    { name: "noDedupe", goal: 1, proven: true },
    { name: "ringsOnNoise", goal: 2, proven: true },
  ]);
  assert.equal(run.verdict.level, "standard");
});

test("control: the evidence gate is green on an untouched copy of the sample", async () => {
  const run = await evidence;
  assert.equal(run.code, 0, run.stdout);
  assert.equal(run.verdict.verdict, "green");
  assert.deepEqual(run.failing, []);
  assert.deepEqual(
    run.verdict.answers.map((entry) => `${entry.question} ${entry.without ?? "all"}: ${entry.answer}`),
    ["Q1 all: no", "Q1 dedupe: yes", "Q1 pressOnly: no", "Q1 genuine: no", "Q2 all: no", "Q2 dedupe: no", "Q2 pressOnly: yes", "Q2 genuine: no"],
  );
});

test("control: the connect gate is green on an untouched copy of the sample", async () => {
  const run = await connect;
  assert.equal(run.code, 0, run.stdout);
  assert.equal(run.verdict.verdict, "green");
  assert.deepEqual(run.failing, []);
  assert.deepEqual(run.verdict.observed, [
    { goal: 1, status: "holds" },
    { goal: 2, status: "holds" },
  ]);
});

test("control: with the scan taken out, the untouched copy gets the same connect verdict, byte for byte", async () => {
  const real = await connect;
  const behind = await connectBehind;
  assert.equal(behind.json, real.json);
  assert.equal(behind.stdout, real.stdout);
});

test("control: with the scan taken out, the untouched copy gets the same proof verdict, byte for byte", async () => {
  const real = await proof;
  const behind = await proofBehind;
  assert.equal(behind.json, real.json);
  assert.equal(behind.stdout, real.stdout);
});

test("control: with the scan taken out, the untouched copy gets the same evidence verdict, byte for byte", async () => {
  const real = await evidence;
  const behind = await evidenceBehind;
  assert.equal(behind.json, real.json);
  assert.equal(behind.stdout, real.stdout);
});

test("control: classes.ts names every test file of this folder once, and no case twice", () => {
  const files = readdirSync(import.meta.dirname)
    .filter((name) => name.endsWith(".test.ts") && name !== "controls.test.ts")
    .sort();
  assert.deepEqual(CLASSES.map((row) => row.file).sort(), files);
  const ids = CLASSES.flatMap((row) => [...row.cases, ...(row.limits ?? [])]);
  assert.equal(new Set(ids).size, ids.length, "a case id is used in two classes");
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});
