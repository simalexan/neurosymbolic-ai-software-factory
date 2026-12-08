import assert from "node:assert/strict";
import { test } from "node:test";
import { evidenceOutcome, groundFailure, obligationPassed, proofOutcome } from "../../src/gate/outcome.ts";
import type { Check } from "../../src/types.ts";
import { bad, GROUND, MANIFEST, MODEL, ok, WRONG } from "./samples.ts";
import { BELL_ROW_LINES, BELL_ROWS, BELL_WORLD_FIELDS } from "../rows/samples.ts";

const PROOF_LINES: Check[] = [
  ok("obligation:top"),
  ok("obligation:goal:1"),
  ok("obligation-absent:goal-false:1"),
  ok("obligation:goal:2"),
  ok("obligation-absent:goal-false:2"),
  ok("obligation:bridge"),
  ok("obligation:wrong:noDedupe"),
  ok("obligation:wrong:ringsOnNoise"),
  ...BELL_ROW_LINES.map((id) => ok(id)),
];

const APPROVED = { state: "rows", rows: BELL_ROWS } as const;

function without(lines: readonly Check[], id: string, replacement?: Check): Check[] {
  return lines.flatMap((line) => (line.id === id ? (replacement === undefined ? [] : [replacement]) : [line]));
}

test("every goal proven, every wrong version proven wrong and every row decided again: the three summary checks pass", () => {
  const outcome = proofOutcome(MANIFEST, WRONG, [...GROUND, ...PROOF_LINES], APPROVED, new Map(), BELL_WORLD_FIELDS);
  assert.deepEqual(outcome.goals, [
    { id: 1, status: "proven" },
    { id: 2, status: "proven" },
  ]);
  assert.deepEqual(outcome.wrong, [
    { name: "noDedupe", goal: 1, proven: true },
    { name: "ringsOnNoise", goal: 2, proven: true },
  ]);
  assert.deepEqual(outcome.checks, [
    { id: "goals", ok: true, detail: "2 of 2 goals proven" },
    { id: "wrong-versions", ok: true, detail: "2 wrong versions proven wrong; every goal is broken by at least one" },
    {
      id: "rows",
      ok: true,
      detail: "4 of 4 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 1 forbidden by it, rows 2 and 1 on either side of its line; goal 2: 1 forbidden by it, rows 4 and 3 on either side of its line; answered by the person",
    },
  ]);
});

test("an absent optional theorem never counts: obligation-absent is not obligation", () => {
  assert.equal(obligationPassed(PROOF_LINES, "goal-false:1"), false);
  assert.equal(obligationPassed(PROOF_LINES, "goal:1"), true);
  assert.equal(obligationPassed([bad("obligation:goal:1")], "goal:1"), false);
});

test("a goal whose theorem failed its audit line is unproven, and only that goal", () => {
  const lines = without(PROOF_LINES, "obligation:goal:2", bad("obligation:goal:2", "no constant Verdict.goal2"));
  const outcome = proofOutcome(MANIFEST, WRONG, [...GROUND, ...lines]);
  assert.deepEqual(outcome.goals.map((goal) => goal.status), ["proven", "unproven"]);
  assert.deepEqual(outcome.checks[0], { id: "goals", ok: false, detail: "1 of 2 goals proven; goal 2 is unproven" });
  assert.equal(outcome.checks[1]?.ok, true);
});

test("a goal with a checked goal-false theorem is false as written, and the gate stays red", () => {
  const lines = without(without(PROOF_LINES, "obligation:goal:2", bad("obligation:goal:2")), "obligation-absent:goal-false:2", ok("obligation:goal-false:2"));
  const outcome = proofOutcome(MANIFEST, WRONG, [...GROUND, ...lines]);
  assert.deepEqual(outcome.goals.map((goal) => goal.status), ["proven", "false as written"]);
  assert.deepEqual(outcome.checks[0], { id: "goals", ok: false, detail: "1 of 2 goals proven; goal 2 is false as written" });
});

test("planted: a goal both proven and shown false is reported as a contradiction, not as proven", () => {
  const lines = without(PROOF_LINES, "obligation-absent:goal-false:1", ok("obligation:goal-false:1"));
  const outcome = proofOutcome(MANIFEST, WRONG, [...GROUND, ...lines]);
  assert.equal(outcome.goals[0]?.status, "unproven");
  assert.equal(outcome.checks[0]?.ok, false);
  assert.match(outcome.checks[0]?.detail ?? "", /goal 1 has a theorem that proves it and one that shows it false/);
});

test("planted: with the ground broken nothing is called proven, whatever the theorem lines say", () => {
  for (const broken of ["frozen", "scan", "replay", "kernel", "closed-world", "frozen-after", "doc:Spec.Goal1", "spec:Spec.Goal1", "conjunction"]) {
    const ground = GROUND.some((line) => line.id === broken) ? GROUND.map((line) => (line.id === broken ? bad(broken) : line)) : [...GROUND, bad(broken)];
    const outcome = proofOutcome(MANIFEST, WRONG, [...ground, ...PROOF_LINES]);
    assert.deepEqual(outcome.goals.map((goal) => goal.status), ["unproven", "unproven"], broken);
    assert.deepEqual(outcome.wrong.map((entry) => entry.proven), [false, false], broken);
    assert.deepEqual(outcome.checks.map((line) => `${line.id} ${line.ok}`), ["goals false", "wrong-versions false", "rows false"], broken);
    assert.match(outcome.checks[0]?.detail ?? "", new RegExp(`^not established: the check ${broken.replaceAll(".", "\\.")} failed`), broken);
  }
});

test("a failed theorem line is not ground: the other theorems still count", () => {
  assert.equal(groundFailure([...GROUND, bad("obligation:wrong:noDedupe")]), null);
  assert.equal(groundFailure([...GROUND, bad("tables")]), "tables");
  assert.equal(groundFailure([bad("kit"), bad("layout")]), "kit");
});

test("a wrong version that is not proven wrong fails wrong-versions and leaves the goals alone", () => {
  const lines = without(PROOF_LINES, "obligation:wrong:ringsOnNoise", bad("obligation:wrong:ringsOnNoise"));
  const outcome = proofOutcome(MANIFEST, WRONG, [...GROUND, ...lines]);
  assert.equal(outcome.checks[0]?.ok, true);
  assert.deepEqual(outcome.checks[1], {
    id: "wrong-versions",
    ok: false,
    detail: "wrong version ringsOnNoise is not proven to break goal 2; goal 2 is broken by no wrong version, and factory.json requires one for every goal",
  });
});

test("a goal no wrong version breaks is a failure exactly when the manifest requires one per goal", () => {
  const one = { wrong: WRONG.wrong.slice(0, 1) };
  const lines = without(PROOF_LINES, "obligation:wrong:ringsOnNoise");
  const required = proofOutcome(MANIFEST, one, [...GROUND, ...lines]);
  assert.deepEqual(required.checks[1], { id: "wrong-versions", ok: false, detail: "goal 2 is broken by no wrong version, and factory.json requires one for every goal" });
  const relaxed = proofOutcome({ ...MANIFEST, requireWrongVersionPerGoal: false }, one, [...GROUND, ...lines]);
  assert.deepEqual(relaxed.checks[1], { id: "wrong-versions", ok: true, detail: "1 wrong version proven wrong; factory.json does not require one for every goal" });
  const none = proofOutcome({ ...MANIFEST, requireWrongVersionPerGoal: false }, { wrong: [] }, [...GROUND, ...lines]);
  assert.deepEqual(none.checks[1], { id: "wrong-versions", ok: true, detail: "no wrong version is listed; factory.json does not require one for every goal" });
});

test("without a readable manifest there is nothing to list and nothing established", () => {
  const outcome = proofOutcome(null, null, [bad("manifest")]);
  assert.deepEqual(outcome.goals, []);
  assert.deepEqual(outcome.wrong, []);
  assert.deepEqual(outcome.checks.map((line) => line.ok), [false, false, false]);
});

const EVIDENCE_LINES: Check[] = [
  ok("obligation:answer-no:Q1:all"),
  ok("obligation-absent:answer-yes:Q1:all"),
  ok("obligation-absent:answer-no:Q1:once"),
  ok("obligation:answer-yes:Q1:once"),
  ok("obligation:answer-no:Q2:all"),
  ok("obligation-absent:answer-yes:Q2:all"),
  ok("obligation:answer-no:Q2:once"),
  ok("obligation-absent:answer-yes:Q2:once"),
];

test("an answer is the one theorem that passed: no, yes, in the order of model.json", () => {
  const outcome = evidenceOutcome(MODEL, [...GROUND, ...EVIDENCE_LINES]);
  assert.deepEqual(outcome.answers, [
    { question: "Q1", without: null, answer: "no" },
    { question: "Q1", without: "once", answer: "yes" },
    { question: "Q2", without: null, answer: "no" },
    { question: "Q2", without: "once", answer: "no" },
  ]);
  assert.deepEqual(outcome.checks, [{ id: "answers", ok: true, detail: "4 of 4 answers checked by Lean: 3 no, 1 yes" }]);
});

test("neither theorem, a failed theorem, and both theorems each leave the answer unchecked", () => {
  const neither = without(EVIDENCE_LINES, "obligation:answer-no:Q2:once", ok("obligation-absent:answer-no:Q2:once"));
  const failed = without(EVIDENCE_LINES, "obligation:answer-no:Q2:once", bad("obligation:answer-no:Q2:once"));
  const both = without(EVIDENCE_LINES, "obligation-absent:answer-yes:Q2:once", ok("obligation:answer-yes:Q2:once"));
  for (const lines of [neither, failed, both]) {
    const outcome = evidenceOutcome(MODEL, [...GROUND, ...lines]);
    assert.deepEqual(outcome.answers.map((entry) => entry.answer), ["no", "yes", "no", "unchecked"]);
    assert.equal(outcome.checks[0]?.ok, false);
  }
  assert.match(evidenceOutcome(MODEL, [...GROUND, ...neither]).checks[0]?.detail ?? "", /^3 of 4 answers checked; Q2 without once is unchecked: neither answer_no nor answer_yes passed the audit$/);
  assert.match(evidenceOutcome(MODEL, [...GROUND, ...both]).checks[0]?.detail ?? "", /Q2 without once has a checked "no" and a checked "yes"/);
});

test("planted: with the ground broken every answer is unchecked", () => {
  const ground = GROUND.map((line) => (line.id === "kernel" ? bad("kernel") : line));
  const outcome = evidenceOutcome(MODEL, [...ground, ...EVIDENCE_LINES]);
  assert.deepEqual(outcome.answers.map((entry) => entry.answer), ["unchecked", "unchecked", "unchecked", "unchecked"]);
  assert.deepEqual(outcome.checks, [{ id: "answers", ok: false, detail: "not established: the check kernel failed, and no theorem counts on that ground" }]);
});

test("without a model the evidence gate lists no answer and fails", () => {
  const outcome = evidenceOutcome(null, [bad("manifest")]);
  assert.deepEqual(outcome.answers, []);
  assert.equal(outcome.checks[0]?.ok, false);
});
