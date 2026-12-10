// The report never says more than the gate did. Each test plants a verdict file that would let a
// careless report say "proven" or "no", and requires the report to say less.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderReport } from "../../src/report/render-report.ts";
import { evidenceVerdict, failing, GOAL_1, GOAL_2, GREEN_ANSWERS, inputOf, MODEL, passingChecks, proofVerdict, section, WRONG, type Scenario } from "./helpers.ts";

function reportOf(scenario: Scenario): { text: string; notClean: string[] } {
  return renderReport(inputOf(scenario));
}

/** No goal is reported as proven, no wrong version as proven wrong. */
function assertNothingProven(text: string): void {
  const goals = section(text, "## Goals");
  assert.equal(goals.some((line) => line.includes("**proven**")), false, goals.join("\n"));
  assert.equal(goals.includes("2 goals: 0 proven, 0 false as written, 2 unproven."), true, goals.join("\n"));
  assert.equal(goals.some((line) => line.startsWith("  - Proven to be broken")), false);
  // Nor is anything concluded about the goals themselves from a verdict that is not used.
  assert.equal(goals.some((line) => line.includes("may say nothing")), false);
  assert.equal(section(text, "## Wrong versions").some((line) => line.includes("**proven wrong**")), false);
}

/** No answer is reported as no or yes, and no switch as holding anything up or nothing. */
function assertNothingAnswered(text: string): void {
  const answers = section(text, "## Answers in the model");
  assert.equal(answers.some((line) => /\*\*(no|yes)\*\*/.test(line)), false, answers.join("\n"));
  assert.equal(answers.filter((line) => line.includes("**not checked**")).length, 2);
  const map = section(text, "## What holds up each answer").join("\n");
  assert.equal(/Holds up/.test(map), false, map);
  assert.equal((map.match(/Not known for `Q1` and `Q2`/g) ?? []).length, 3);
}

test("a missing proof verdict file: reported as missing, and every goal is unproven", () => {
  const { text, notClean } = reportOf({ proof: "absent" });
  assert.deepEqual(notClean, ["the proof gate is not green (missing)"]);
  assert.equal(section(text, "## Verdicts").includes("- Proof gate: **no verdict**. The verdict file that was named does not exist."), true);
  assertNothingProven(text);
  assert.equal(section(text, "## Goals").includes("  - Not proven: the proof verdict file does not exist."), true);
  assert.equal(section(text, "## Wrong versions").includes("  - Not proven wrong: the proof verdict file does not exist."), true);
  assert.equal(section(text, "## What was not checked").includes("- Everything the proof gate checks: this report has no usable proof verdict."), true);
});

test("a file that is not a verdict of this gate for this component is not used", () => {
  const green = proofVerdict();
  const cases: [string, NonNullable<Scenario["proof"]>, string][] = [
    ["not JSON", "VERDICT green\n", "proof verdict is not strict JSON: unexpected character at line 1, column 1"],
    ["another component", proofVerdict({ component: "ledger" }), 'proof verdict: it is a verdict for the component "ledger", not for "bell"'],
    ["the other gate", evidenceVerdict(), "proof verdict: it is a verdict of the evidence gate, not of the proof gate"],
    ["an unknown key", JSON.stringify({ ...green, approvedBy: "an agent" }), "proof verdict: approvedBy is an unknown key"],
    ["a key written twice", JSON.stringify(green).replace('"verdict":"green"', '"verdict":"red","verdict":"green"'), 'proof verdict is not strict JSON: duplicate key "verdict" in the top-level object at line 1, column '],
    ["a status the gate does not have", JSON.stringify({ ...green, goals: [{ id: 1, status: "verified" }, { id: 2, status: "proven" }] }), 'proof verdict: goals[0].status must be one of "proven", "false as written", "refuted for this implementation", "unproven", found "verified"'],
    ["empty", "", "proof verdict is not strict JSON: unexpected end of the text at line 1, column 1"],
  ];
  for (const [what, proof, problem] of cases) {
    const { text, notClean } = reportOf({ proof });
    assert.deepEqual(notClean, ["the proof gate is not green (unusable)"], what);
    const verdicts = section(text, "## Verdicts");
    assert.equal(verdicts.includes("- Proof gate: **no usable verdict**. The file is not a verdict of the proof gate for this component:"), true, what);
    assert.equal(verdicts.some((line) => line.startsWith("  - `") && line.includes(problem)), true, `${what}\n${verdicts.join("\n")}`);
    assertNothingProven(text);
  }
});

test("a verdict about other goals or other wrong versions than the component has is stale, and not used", () => {
  const oneGoal = reportOf({ proof: proofVerdict({ goals: [{ id: 1, status: "proven" }] }) });
  assert.deepEqual(oneGoal.notClean, ["the proof gate is not green (stale)"]);
  assert.deepEqual(section(oneGoal.text, "## Verdicts").slice(2, 4), [
    "- Proof gate: **no usable verdict**. The file says green, but it does not fit the component's files as they are now, so no line of it is used:",
    "  - `it lists the goals 1, and factory.json has the goals 1, 2`",
  ]);
  assertNothingProven(oneGoal.text);
  assert.equal(section(oneGoal.text, "## Goals").includes("  - Not proven: the proof verdict does not fit the component's files; its line for this goal says proven, and that does not count."), true);

  // wrong.json gained a wrong version after the verdict was written.
  const extra = { wrong: [...WRONG.wrong, { name: "late", mistake: "added after the gate ran", implementation: "Wrong.late", goal: 1, theorem: "Wrong.late_breaks_goal1" }] };
  const grown = reportOf({ wrong: extra });
  assert.deepEqual(grown.notClean, ["the proof gate is not green (stale)"]);
  assert.match(grown.text, /  - `it lists the wrong versions noCheck \(goal 2\), noDedupe \(goal 1\), and wrong\.json has late \(goal 1\), noCheck \(goal 2\), noDedupe \(goal 1\)`/);
  assertNothingProven(grown.text);

  // The same name, pointed at another goal.
  const moved = reportOf({ proof: proofVerdict({ wrong: [{ name: "noDedupe", goal: 2, proven: true }, { name: "noCheck", goal: 2, proven: true }] }) });
  assert.deepEqual(moved.notClean, ["the proof gate is not green (stale)"]);
});

test("a verdict that says green against its own lines is read as red, and no line of it is used", () => {
  const cases: [string, ReturnType<typeof proofVerdict>, string][] = [
    ["a failing check", proofVerdict({ checks: failing(passingChecks("proof"), { kernel: "leanchecker rejected Impl" }) }), "it says green and lists 1 failing check"],
    ["an unproven goal", proofVerdict({ goals: [{ id: 1, status: "proven" }, { id: 2, status: "unproven" }] }), "it says green and lists a goal that is not proven (2)"],
    ["a goal false as written", proofVerdict({ goals: [{ id: 1, status: "false as written" }, { id: 2, status: "proven" }] }), "it says green and lists a goal that is not proven (1)"],
    ["a wrong version not proven wrong", proofVerdict({ wrong: [{ name: "noDedupe", goal: 1, proven: false }, { name: "noCheck", goal: 2, proven: true }] }), "it says green and lists a wrong version that is not proven wrong"],
    ["no check at all", proofVerdict({ checks: [] }), "it says green and lists no check"],
  ];
  for (const [what, proof, problem] of cases) {
    const { text, notClean } = reportOf({ proof });
    assert.deepEqual(notClean, ["the proof gate is not green (inconsistent)"], what);
    assert.deepEqual(section(text, "## Verdicts").slice(2, 4), ["- Proof gate: **red**. The file says green, but its own lines say otherwise, so it is read as red and no line of it is used:", `  - \`${problem}\``], what);
    assertNothingProven(text);
  }
});

test("a red verdict whose failing check is not about a proof: the gate's own 'proven' does not count", () => {
  for (const id of ["toolchain", "kit", "layout", "manifest", "frozen", "approval", "sentences", "scan", "table", "build", "replay", "kernel", "frozen-after"]) {
    const verdict = proofVerdict({ verdict: "red", checks: failing(passingChecks("proof"), { [id]: "it failed" }) });
    const { text, notClean } = reportOf({ proof: verdict });
    assert.deepEqual(notClean, ["the proof gate is not green (red)"], id);
    assertNothingProven(text);
    const goals = section(text, "## Goals");
    assert.equal(goals.includes(`  - Not proven: the proof gate is red at its check \`${id}\`; its line for this goal says proven, and that does not count.`), true, `${id}\n${goals.join("\n")}`);
    assert.equal(section(text, "## Wrong versions").includes(`  - Not proven wrong: the proof gate is red at its check \`${id}\`; its line for this wrong version says proven, and that does not count.`), true, id);
  }
  // A check id this report has never heard of is treated the same way.
  const unknown = proofVerdict({ verdict: "red", checks: [...passingChecks("proof"), { id: "something-new", ok: false, detail: "x" }] });
  assertNothingProven(reportOf({ proof: unknown }).text);
  // And so is a red verdict that names no failing check.
  const silent = reportOf({ proof: proofVerdict({ verdict: "red" }) }).text;
  assertNothingProven(silent);
  assert.equal(section(silent, "## Goals").includes("  - Not proven: the proof gate is red and names no failing check; its line for this goal says proven, and that does not count."), true);
  assert.match(silent, /- Proof gate: \*\*red\*\*\..* The file names no failing check\./);
});

test("a wrong version the gate did not prove wrong breaks no goal in the report", () => {
  const checks = failing(passingChecks("proof"), { "wrong-versions": "1 of 2 wrong versions proven wrong" });
  const { text } = reportOf({ proof: proofVerdict({ verdict: "red", checks, wrong: [{ name: "noDedupe", goal: 1, proven: true }, { name: "noCheck", goal: 2, proven: false }] }) });
  const goals = section(text, "## Goals");
  assert.equal(goals.includes(`- Goal 1: **proven**. \`${GOAL_1}\``), true);
  assert.equal(goals.includes("  - Proven to be broken by the wrong version `noDedupe`."), true);
  assert.equal(goals.includes(`- Goal 2: **proven**. \`${GOAL_2}\``), true);
  assert.equal(goals.includes("  - No wrong version is proven to break this goal, so the goal may say nothing (step 8)."), true);
  assert.deepEqual(section(text, "## Wrong versions").slice(4, 7), [
    "- `noDedupe`, meant to break goal 1: **proven wrong**. The mistake: `forgets that the bell has rung`",
    "- `noCheck`, meant to break goal 2: **not proven wrong**. The mistake: `rings on noise as well as on a press`",
    "  - Not proven wrong: the proof gate lists it as not proven wrong.",
  ]);
});

test("a model with no evidence verdict, a missing one, or an unusable one: no answer is reported as checked", () => {
  const notGiven = reportOf({ model: MODEL });
  assert.deepEqual(notGiven.notClean, ["the evidence gate is not green (not-given)"]);
  assert.equal(section(notGiven.text, "## Verdicts").includes("- Evidence gate: **no verdict**. No evidence verdict file was given."), true);
  assertNothingAnswered(notGiven.text);
  assert.equal(section(notGiven.text, "## Answers in the model").includes("- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **not checked**: no evidence verdict was given."), true);
  assert.equal(section(notGiven.text, "## What was not checked").includes("- Everything the evidence gate checks: this report has no usable evidence verdict."), true);

  const missing = reportOf({ model: MODEL, evidence: "absent" });
  assert.deepEqual(missing.notClean, ["the evidence gate is not green (missing)"]);
  assertNothingAnswered(missing.text);

  const wrongGate = reportOf({ model: MODEL, evidence: proofVerdict() });
  assert.deepEqual(wrongGate.notClean, ["the evidence gate is not green (unusable)"]);
  assertNothingAnswered(wrongGate.text);
});

test("an evidence verdict that does not cover the model's questions and switches is stale, and not used", () => {
  const lacking = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: GREEN_ANSWERS.filter((entry) => entry.without !== "log") }) });
  assert.deepEqual(lacking.notClean, ["the evidence gate is not green (stale)"]);
  assert.match(lacking.text, /  - `it has no answer for: Q1 log; Q2 log`/);
  assertNothingAnswered(lacking.text);

  const extra = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: [...GREEN_ANSWERS, { question: "Q3", without: null, answer: "no" }] }) });
  assert.match(extra.text, /  - `it has answers model\.json does not ask for: Q3 \(full machine\)`/);
  assertNothingAnswered(extra.text);

  // An evidence verdict for a component that has no model at all.
  const noModel = reportOf({ evidence: evidenceVerdict() });
  assert.deepEqual(noModel.notClean, ["the evidence gate is not green (stale)"]);
  assert.match(noModel.text, /  - `the component has no model\.json, so there is nothing an evidence verdict could be about`/);
});

test("an evidence verdict that is green against its own lines, or red at a check that is not about an answer, gives no answer", () => {
  const unchecked = GREEN_ANSWERS.map((entry) => (entry.question === "Q1" && entry.without === "log" ? { ...entry, answer: "unchecked" as const } : entry));
  const inconsistent = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: unchecked }) });
  assert.deepEqual(inconsistent.notClean, ["the evidence gate is not green (inconsistent)"]);
  assertNothingAnswered(inconsistent.text);

  const atKernel = reportOf({ model: MODEL, evidence: evidenceVerdict({ verdict: "red", checks: failing(passingChecks("evidence"), { kernel: "leanchecker rejected Certs.Q1_all" }) }) });
  assert.deepEqual(atKernel.notClean, ["the evidence gate is not green (red)"]);
  assertNothingAnswered(atKernel.text);
  assert.equal(section(atKernel.text, "## Answers in the model").includes("- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **not checked**: the evidence gate is red at its check `kernel`."), true);

  // The three checks the evidence gate got after the report was built: none of them is about an answer itself.
  const later: [string, string][] = [
    ["declared:Model.machine", "Model.machine is declared in module Certs.Q1_all, not in Model"],
    ["layout", "Certs/Q9_all.lean matches no question and machine of model.json"],
    ["approval", "approval.json is missing: nobody approved these goals"],
  ];
  for (const [id, detail] of later) {
    const red = reportOf({ model: MODEL, evidence: evidenceVerdict({ verdict: "red", checks: failing(passingChecks("evidence"), { [id]: detail }) }) });
    assertNothingAnswered(red.text);
    assert.equal(section(red.text, "## Answers in the model").includes(`- Question \`Q1\`, Lean predicate \`Model.Q1\`, the sentence \`Can the bell ring twice?\`: **not checked**: the evidence gate is red at its check \`${id}\`.`), true, id);
  }
});

test("problems in the component's own files are listed, make every verdict stale, and never hide a section", () => {
  // A green verdict cannot be about files a gate would stop at: the files changed after it was written.
  const brokenManifest = reportOf({ files: { "factory.json": "{}" } });
  assert.equal(brokenManifest.notClean.length, 2);
  assert.equal(brokenManifest.notClean[0], "the proof gate is not green (stale)");
  assert.match(brokenManifest.notClean[1] ?? "", /^[0-9]+ problems in the component's files$/);
  assert.deepEqual(section(brokenManifest.text, "## Goals"), ["## Goals", "", "The goals cannot be listed: `factory.json` has problems (see the problems section).", ""]);
  assert.equal(section(brokenManifest.text, "## Problems in the component's files").includes("- `factory.json: factory is missing`"), true);
  assert.match(brokenManifest.text, /  - `the component's files now have [0-9]+ problems that a gate run reports, so the verdict was computed from other files`/);

  const brokenSpec = reportOf({ files: { "Spec.lean": "def nothing : Nat := 0\n" } });
  assert.deepEqual(section(brokenSpec.text, "## Trust list"), ["## Trust list", "", "The trust list cannot be read: `Spec.lean` has problems (see the problems section).", ""]);
  assert.equal(section(brokenSpec.text, "## Goals").includes("- Goal 1: **unproven**. (no sentence: `Spec.lean` has problems)"), true);
  assert.equal(section(brokenSpec.text, "## Problems in the component's files").includes('- `Spec.lean no "Goal N:" line found`'), true);
  assertNothingProven(brokenSpec.text);

  const brokenModel = reportOf({ files: { "model.json": "[]" }, evidence: evidenceVerdict() });
  assert.deepEqual(section(brokenModel.text, "## Answers in the model"), ["## Answers in the model", "", "The model cannot be read: `model.json` has problems (see the problems section).", ""]);
  // model.json is the evidence gate's file: the proof verdict is still used, the evidence verdict is not.
  assert.deepEqual(brokenModel.notClean, ["the evidence gate is not green (stale)", "1 problem in the component's files"]);
  assert.equal(section(brokenModel.text, "## Goals").includes("2 goals: 2 proven, 0 false as written, 0 unproven."), true);

  // The person's sentence changed after the verdict: what was proven is no longer what goals.md says.
  const changedGoal = reportOf({ files: { "goals.md": "1. The bell rings at most twice.\n2. The bell never rings if the button was never pressed.\n" } });
  assert.deepEqual(changedGoal.notClean, ["the proof gate is not green (stale)", "1 problem in the component's files"]);
  assert.equal(section(changedGoal.text, "## Problems in the component's files").some((line) => line.includes("goals.md line 1: goal 1 is not word for word")), true);
  assert.match(changedGoal.text, /  - `the component's files now have a problem that a gate run reports, so the verdict was computed from other files`/);
  assertNothingProven(changedGoal.text);
});

test("a contract test that names no assumption is a problem of the report, and makes no verdict stale", () => {
  const { text, notClean } = reportOf({ files: { "connect/contracts/old.test.ts": "// Assumption: the wire delivers each call once.\n" } });
  assert.deepEqual(notClean, ["1 problem in the component's files"]);
  assert.equal(section(text, "## Goals").includes("2 goals: 2 proven, 0 false as written, 0 unproven."), true);
  assert.equal(section(text, "## Problems in the component's files").includes('- `connect/contracts/old.test.ts: its first line names a sentence that is not an "Assumption:" line of Spec.lean`'), true);
});

test("a line of the verdict that its own audit check contradicts is lowered, never believed", () => {
  // Goal 2 is unproven, so the failing `goals` check fits the list; goal 1's line is the planted one.
  const checks = failing(passingChecks("proof"), { "obligation:goal:1": "Verdict.goal1 has another type", "obligation:goal:2": "Verdict.goal2 is not declared", "obligation:top": "Verdict.goals_hold is not declared", goals: "x" });
  const { text } = reportOf({ proof: proofVerdict({ verdict: "red", checks, goals: [{ id: 1, status: "proven" }, { id: 2, status: "unproven" }] }) });
  const goals = section(text, "## Goals");
  assert.equal(goals.includes(`- Goal 1: **unproven**. \`${GOAL_1}\``), true);
  assert.equal(goals.includes("  - Not proven: the proof gate lists it as proven, but its own check `obligation:goal:1` failed."), true);
  assert.equal(goals.includes(`- Goal 2: **unproven**. \`${GOAL_2}\``), true);

  const wrongChecks = [...failing(passingChecks("proof"), { "wrong-versions": "x" }), { id: "obligation:wrong:noCheck", ok: false, detail: "Wrong.noCheck_breaks_goal2 is not declared" }];
  const wrong = reportOf({ proof: proofVerdict({ verdict: "red", checks: wrongChecks }) }).text;
  assert.equal(section(wrong, "## Wrong versions").includes("  - Not proven wrong: the proof gate lists it as proven wrong, but its own check `obligation:wrong:noCheck` failed."), true);
  assert.equal(section(wrong, "## Goals").includes("  - No wrong version is proven to break this goal, so the goal may say nothing (step 8)."), true);

  const falseChecks = [...failing(passingChecks("proof"), { "obligation:goal:2": "x", "obligation:top": "x", goals: "x" }), { id: "obligation:goal-false:2", ok: false, detail: "Verdict.goal2_false is not declared" }];
  const falsely = reportOf({ proof: proofVerdict({ verdict: "red", checks: falseChecks, goals: [{ id: 1, status: "proven" }, { id: 2, status: "false as written" }] }) }).text;
  assert.equal(section(falsely, "## Goals").includes("  - Not proven: the proof gate lists it as false as written, but its own check `obligation:goal-false:2` failed."), true);
  assert.equal(section(falsely, "## Goals").some((line) => line.includes("**false as written**")), false);
});

test("a proof verdict whose goals check failed while it lists every goal as proven contradicts itself, and no goal is proven", () => {
  const checks = failing(passingChecks("proof"), { goals: "1 of 2 goals proven; goal 2 is unproven" });
  const { text, notClean } = reportOf({ proof: proofVerdict({ verdict: "red", checks }) });
  assert.deepEqual(notClean, ["the proof gate is not green (inconsistent)"]);
  assert.deepEqual(section(text, "## Verdicts").slice(2, 4), ["- Proof gate: **red**. The file says red, and its own lines contradict each other, so no line of it is used:", "  - `its check goals failed, and it lists every goal as proven`"]);
  assertNothingProven(text);
  assert.equal(section(text, "## Goals").includes("  - Not proven: the proof verdict contradicts itself; its line for this goal says proven, and that does not count."), true);
});
