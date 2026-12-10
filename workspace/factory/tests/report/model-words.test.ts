// What the report may say about the model. Lean checks statements about Lean names: a machine and
// a predicate of Model.lean. model.json pairs those names with English, and no tool compares the
// two. So the report names the Lean constant beside every sentence, words every answer about the
// Lean names, and never states a sentence as checked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderReport } from "../../src/report/render-report.ts";
import type { ModelFile } from "../../src/types.ts";
import { evidenceVerdict, failing, GREEN_ANSWERS, inputOf, MODEL, passingChecks, section, type Scenario } from "./helpers.ts";

function reportOf(scenario: Scenario): { text: string; notClean: string[] } {
  return renderReport(inputOf(scenario));
}

test("each answer names the question's Lean predicate and the machine, and is worded about those names", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  const answers = section(text, "## Answers in the model");
  assert.deepEqual(answers.slice(7), [
    "Each answer is about two Lean names of `Model.lean`: the question's predicate, and the machine `Model.machine`, which `model.json` names as the full machine. The sentence beside a predicate is the English of `model.json`; no tool compares the two (see what was not checked). Every answer holds in the model, within the bounds above.",
    "",
    "- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q1` holds (theorem `Certs.Q1_all.answer_no` in `Certs/Q1_all.lean`).",
    "- Question `Q2`, Lean predicate `Model.Q2`, the sentence `Can the bell ring when the button was never pressed?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q2` holds (theorem `Certs.Q2_all.answer_no` in `Certs/Q2_all.lean`).",
    "",
  ]);
  const yes = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: GREEN_ANSWERS.map((entry) => (entry.question === "Q1" && entry.without === null ? { ...entry, answer: "yes" as const } : entry)) }) }).text;
  assert.equal(
    section(yes, "## Answers in the model").includes(
      "- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **yes**. Checked by Lean: some sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q1` holds (theorem `Certs.Q1_all.answer_yes` in `Certs/Q1_all.lean`).",
    ),
    true,
  );
});

test("no fixed words of the report assert model.json's English: not of a question, a switch or the full machine", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  const model = [...section(text, "## Answers in the model"), ...section(text, "## What holds up each answer")].join("\n");
  for (const phrase of ["with every rule and assumption in place", "where this happens", "changes no answer", "was removed in turn"]) assert.equal(model.includes(phrase), false, phrase);
});

test("the map names each switch's Lean machine beside its sentence, and compares the answers of two Lean machines", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  assert.deepEqual(section(text, "## What holds up each answer").slice(7), [
    "`model.json` pairs each rule or assumption below with a Lean machine that is meant to be `Model.machine` without it. Every question was asked again of that machine, and its answer compared with the answer for `Model.machine`.",
    "",
    "- Rule `dedupe`, Lean machine `Model.without_dedupe`, the sentence `the handler remembers that the bell has rung`",
    "  - Holds up `Q1`: the answer for `Model.Q1` is no for `Model.machine` and yes for `Model.without_dedupe`.",
    "- Assumption `genuine`, Lean machine `Model.without_genuine`, the sentence `a press arrives only if the button was really pressed`",
    "  - Holds up `Q2`: the answer for `Model.Q2` is no for `Model.machine` and yes for `Model.without_genuine`.",
    "- Rule `log`, Lean machine `Model.without_log`, the sentence `the handler writes a log line for every call`",
    "  - Holds up nothing: a finding for the person. Every question gets the same answer for `Model.without_log` as for `Model.machine`. This is about the model's answers only: whether a proof of a goal rests on this rule is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).",
    "",
  ]);
});

test("switches whose machines model.json swapped are shown with the machine each one names, so a reader can see it", () => {
  const swapped: ModelFile = { ...MODEL, switches: MODEL.switches.map((entry, index) => (index === 0 ? { ...entry, machine: "Model.without_genuine" } : index === 1 ? { ...entry, machine: "Model.without_dedupe" } : entry)) };
  const { text } = reportOf({ model: swapped, evidence: evidenceVerdict() });
  const map = section(text, "## What holds up each answer");
  assert.equal(map.includes("- Rule `dedupe`, Lean machine `Model.without_genuine`, the sentence `the handler remembers that the bell has rung`"), true, map.join("\n"));
});

test("an assumption that holds up no answer: the line is about the model only, and says that a proof may still rest on it", () => {
  const idle = GREEN_ANSWERS.map((entry) => (entry.without === "genuine" ? { ...entry, answer: "no" as const } : entry));
  const { text, notClean } = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: idle }) });
  assert.deepEqual(notClean, []);
  const map = section(text, "## What holds up each answer");
  assert.equal(
    map.includes(
      "  - Holds up nothing: a finding for the person. Every question gets the same answer for `Model.without_genuine` as for `Model.machine`. This is about the model's answers only: whether a proof of a goal rests on this assumption is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).",
    ),
    true,
    map.join("\n"),
  );
});

test("a question whose answer no switch holds up is named as a finding", () => {
  const idle = GREEN_ANSWERS.map((entry) => (entry.without === "genuine" ? { ...entry, answer: "no" as const } : entry));
  const { text, notClean } = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: idle }) });
  assert.deepEqual(notClean, []);
  assert.deepEqual(section(text, "## What holds up each answer").slice(-5), [
    "",
    "No rule or assumption holds up these answers, each a finding for the person:",
    "",
    "- Question `Q2`, Lean predicate `Model.Q2`: the answer is no for `Model.machine` and for each machine above. Either the question asks about something no listed rule or assumption decides, or the model lacks the rule or assumption that does (step 12).",
    "",
  ]);
  // With every question held up by some switch, the paragraph is not there.
  assert.equal(reportOf({ model: MODEL, evidence: evidenceVerdict() }).text.includes("No rule or assumption holds up these answers"), false);
});

test("what was not checked: that the model's Lean names mean what model.json says of them", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  assert.equal(
    section(text, "## What was not checked").includes(
      "- Whether the Lean names of the model mean what `model.json` says of them: that each question's predicate asks what its sentence asks, that each switch's machine is `Model.machine` with that one rule or assumption removed, and that `Model.machine` has every rule and assumption in place. No tool compares a sentence with its Lean name: that is a person's reading of `Model.lean`.",
    ),
    true,
  );
  assert.equal(reportOf({}).text.includes("Whether the Lean names of the model"), false);
});

test("an answer whose own audit line failed is not shown as checked, whatever the answer list says", () => {
  // One answer is unchecked, so the failing `answers` check fits the list; Q1 of the full machine is the planted line.
  const answers = GREEN_ANSWERS.map((entry) => (entry.question === "Q2" && entry.without === "log" ? { ...entry, answer: "unchecked" as const } : entry));
  const checks = [
    ...failing(passingChecks("evidence"), { answers: "7 of 8 answers checked; Q1 of the full machine is unchecked: neither answer_no nor answer_yes passed the audit" }),
    { id: "obligation:answer-no:Q1:all", ok: false, detail: "its type is `Factory.Machine.Never Model.State Model.Event Model.without_dedupe Model.Q1`, expected exactly `Factory.Machine.Never Model.State Model.Event Model.machine Model.Q1`" },
  ];
  const { text, notClean } = reportOf({ model: MODEL, evidence: evidenceVerdict({ verdict: "red", checks, answers }) });
  assert.deepEqual(notClean, ["the evidence gate is not green (red)"]);
  const q1 = section(text, "## Answers in the model").find((line) => line.startsWith("- Question `Q1`")) ?? "";
  assert.equal(q1, "- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **unchecked**: the evidence gate lists it as no, but its own check `obligation:answer-no:Q1:all` failed.");
  // Nothing is concluded from it in the map either.
  const map = section(text, "## What holds up each answer");
  assert.equal(map.some((line) => line.startsWith("  - Holds up `Q1`")), false, map.join("\n"));
  assert.equal(map.includes("  - Not known for `Q1`: the answer for `Model.machine` or the answer for `Model.without_dedupe` was not checked."), true, map.join("\n"));

  // An absent theorem contradicts an answer as well.
  const absent = [...failing(passingChecks("evidence"), { answers: "x" }), { id: "obligation-absent:answer-yes:Q1:dedupe", ok: true, detail: "optional theorem Certs.Q1_dedupe.answer_yes is not declared" }];
  const map2 = section(reportOf({ model: MODEL, evidence: evidenceVerdict({ verdict: "red", checks: absent, answers }) }).text, "## What holds up each answer");
  assert.equal(map2.some((line) => line.startsWith("  - Holds up `Q1`")), false, map2.join("\n"));
});

test("a verdict whose summary check failed while its lists show every goal proven or every answer checked contradicts itself", () => {
  const answers = reportOf({ model: MODEL, evidence: evidenceVerdict({ verdict: "red", checks: failing(passingChecks("evidence"), { answers: "7 of 8 answers checked; Q1 without dedupe is unchecked" }) }) });
  assert.deepEqual(answers.notClean, ["the evidence gate is not green (inconsistent)"]);
  assert.deepEqual(section(answers.text, "## Verdicts").slice(3, 5), [
    "- Evidence gate: **red**. The file says red, and its own lines contradict each other, so no line of it is used:",
    "  - `its check answers failed, and it lists every answer as checked`",
  ]);
  assert.equal(/\*\*(no|yes)\*\*/.test(section(answers.text, "## Answers in the model").join("\n")), false);
  assert.equal(section(answers.text, "## What holds up each answer").some((line) => line.includes("Holds up")), false);
});
