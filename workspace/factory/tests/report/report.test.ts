// Every section of the report, from fixture verdicts. One scenario per test, named for what the
// gates said.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTable } from "../../src/connect/table-format.ts";
import { renderTableLean } from "../../src/connect/table-lean.ts";
import { DOPPIO_DID_NOT_RUN } from "../../src/gate/doppio.ts";
import { renderReport } from "../../src/report/render-report.ts";
import { ATOMIC, evidenceVerdict, failing, GENUINE, GOAL_1, GOAL_2, GREEN_ANSWERS, inputOf, INPUTS, MODEL, passingChecks, proofVerdict, section, SECTIONS, WIRE, WRONG, type Scenario } from "./helpers.ts";

function reportOf(scenario: Scenario): { text: string; notClean: string[] } {
  return renderReport(inputOf(scenario));
}

const BOUNDS = ["What the model leaves out (its bounds):", "", "- `one button and one bell`", "- `the count of rings stops at two`", ""];

test("green proof only, no model: every section is there, in order, and the report is clean", () => {
  const { text, notClean } = reportOf({});
  const headings = text.split("\n").filter((line) => line.startsWith("## "));
  assert.deepEqual(headings, SECTIONS);
  assert.deepEqual(notClean, []);
  assert.equal(text.startsWith("# Report: component `bell`\n\n"), true);
  assert.equal(text.endsWith("\n"), true);
  assert.equal(text.endsWith("\n\n"), false);

  assert.deepEqual(section(text, "## Verdicts"), [
    "## Verdicts",
    "",
    `- Proof gate: **green**. Level: standard (the independent kernels did not run). Lean \`4.36.0\`. 21 checks, none failed. Inputs \`${INPUTS}\`.`,
    "- Evidence gate: **no verdict**. None was given, and the component has no model (no `model.json`), so there is nothing for this gate to check.",
    "",
    "A verdict file is taken to be what the gate wrote. This report did not run a gate, and it did not check that the files are still the ones a verdict was computed from: run the gate again and compare the inputs value.",
    "",
  ]);

  assert.deepEqual(section(text, "## Goals"), [
    "## Goals",
    "",
    "Each goal is the person's sentence above its Lean statement. Proven means the Lean version: Lean accepted a proof that the Lean implementation meets the Lean statement.",
    "",
    "These goals are a draft: the component holds no `frozen.sha256` and no `approval.json`, so no approval by a person is on record (step 5).",
    "",
    `- Goal 1: **proven**. \`${GOAL_1}\``,
    "  - Lean statement `Spec.Goal1`, theorem `Verdict.goal1`.",
    "  - Proven to be broken by the wrong version `noDedupe`.",
    `- Goal 2: **proven**. \`${GOAL_2}\``,
    "  - Lean statement `Spec.Goal2`, theorem `Verdict.goal2`.",
    "  - Proven to be broken by the wrong version `noCheck`.",
    "",
    "2 goals: 2 proven, 0 false as written, 0 unproven.",
    "",
  ]);

  assert.deepEqual(section(text, "## Wrong versions"), [
    "## Wrong versions",
    "",
    "Mistakes written on purpose. Each is meant to break one goal, shown by one concrete sequence of calls.",
    "",
    "- `noDedupe`, meant to break goal 1: **proven wrong**. The mistake: `forgets that the bell has rung`",
    "- `noCheck`, meant to break goal 2: **proven wrong**. The mistake: `rings on noise as well as on a press`",
    "",
  ]);

  assert.deepEqual(section(text, "## Answers in the model"), ["## Answers in the model", "", "This component has no model (no `model.json`), so no question was asked of one.", ""]);
  assert.deepEqual(section(text, "## What holds up each answer"), ["## What holds up each answer", "", "This component has no model (no `model.json`), so no question was asked of one.", ""]);
});

test("the trust list: every assumption with its declaration and whether a contract test file exists; then the bounds of Spec.lean", () => {
  const { text, notClean } = reportOf({
    files: {
      "connect/contracts/wire-repeats.test.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/wire-reorders.test.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/genuine.test.ts": `// Assumption: ${GENUINE}\n`,
    },
  });
  assert.deepEqual(section(text, "## Trust list"), [
    "## Trust list",
    "",
    "Every proof above rests on these assumptions about the outside world. Lean does not check them. A contract test checks one against the real service (step 14); this list shows whether a test file exists, never whether a test passed.",
    "",
    `- \`${ATOMIC}\``,
    "  - Declared at `Spec.Handler.step`, Spec.lean line 25.",
    "  - Contract test: none.",
    `- \`${WIRE}\``,
    "  - Declared at `Spec.World.calls`, Spec.lean line 41.",
    "  - Contract test files: `connect/contracts/wire-reorders.test.ts` and `connect/contracts/wire-repeats.test.ts`.",
    `- \`${GENUINE}\``,
    "  - Declared at `Spec.World.genuine`, Spec.lean line 45.",
    "  - Contract test file: `connect/contracts/genuine.test.ts`.",
    "",
    "`Spec.lean` has no `Bound:` line.",
    "",
  ]);
  // A missing contract test is stated, and is not a failure of the report.
  assert.deepEqual(notClean, []);
  const notChecked = section(text, "## What was not checked");
  assert.equal(notChecked.includes(`- The assumption \`${ATOMIC}\`: no contract test exists for it, so it rests on trust alone.`), true);
  assert.equal(notChecked.some((line) => line.includes(WIRE)), false);
  assert.equal(notChecked.includes("- Whether any contract test passes. Contract tests run against the real service; neither the gate nor this report runs them. A listed test file shows that a test exists."), true);
});

test("green proof and evidence: each question with its answer for the full machine, the bounds directly above", () => {
  const { text, notClean } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  assert.deepEqual(notClean, []);
  assert.deepEqual(section(text, "## Answers in the model"), [
    "## Answers in the model",
    "",
    ...BOUNDS,
    "Each answer is about two Lean names of `Model.lean`: the question's predicate, and the machine `Model.machine`, which `model.json` names as the full machine. The sentence beside a predicate is the English of `model.json`; no tool compares the two (see what was not checked). Every answer holds in the model, within the bounds above.",
    "",
    "- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q1` holds (theorem `Certs.Q1_all.answer_no` in `Certs/Q1_all.lean`).",
    "- Question `Q2`, Lean predicate `Model.Q2`, the sentence `Can the bell ring when the button was never pressed?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q2` holds (theorem `Certs.Q2_all.answer_no` in `Certs/Q2_all.lean`).",
    "",
  ]);
  assert.match(text, /- Evidence gate: \*\*green\*\*\. Level: standard \(the independent kernels did not run\)\. Lean `4\.36\.0`\. 17 checks, none failed\./);
});

test("the map: what each switch holds up, and a switch that holds up nothing is a finding, never a failure", () => {
  const { text, notClean } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  assert.deepEqual(section(text, "## What holds up each answer"), [
    "## What holds up each answer",
    "",
    ...BOUNDS,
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
  // The idle switch changes neither the exit code nor any verdict line.
  assert.deepEqual(notClean, []);
  assert.equal(/FAIL|fail/.test(section(text, "## What holds up each answer").join("\n")), false);
});

test("the bounds are repeated: once directly above the answers and once directly above the map", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  const lines = text.split("\n");
  const starts = lines.flatMap((line, index) => (line === BOUNDS[0] ? [index] : []));
  assert.equal(starts.length, 2);
  for (const start of starts) assert.deepEqual(lines.slice(start, start + BOUNDS.length), BOUNDS);
  // Directly above: nothing but the section title stands before the bounds.
  assert.equal(lines[(starts[0] ?? 0) - 2], "## Answers in the model");
  assert.equal(lines[(starts[1] ?? 0) - 2], "## What holds up each answer");
  // A model that lists no bounds says so in both places, instead of saying nothing.
  const none = reportOf({ model: { ...MODEL, bounds: [] }, evidence: evidenceVerdict() }).text;
  assert.equal(none.split("\n").filter((line) => line === "`model.json` lists no bounds for this model.").length, 2);
});

test("a red proof with an unproven goal: the verdict is red, the failing checks are listed, and each goal keeps the gate's own status", () => {
  const checks = failing(passingChecks("proof"), {
    "obligation:top": "Verdict.goals_hold is not declared",
    "obligation:goal:2": "Verdict.goal2 is not declared",
    goals: "1 of 2 goals proven; unproven: 2",
  });
  const verdict = proofVerdict({ verdict: "red", checks, goals: [{ id: 1, status: "proven" }, { id: 2, status: "unproven" }] });
  const { text, notClean } = reportOf({ proof: verdict });
  assert.deepEqual(notClean, ["the proof gate is not green (red)"]);
  assert.deepEqual(section(text, "## Verdicts").slice(2, 6), [
    `- Proof gate: **red**. Level: standard (the independent kernels did not run). Lean \`4.36.0\`. 21 checks, 3 failed. Inputs \`${INPUTS}\`. The failing checks, in the gate's order (read the first one first):`,
    "  - FAIL `obligation:top`: `Verdict.goals_hold is not declared`",
    "  - FAIL `obligation:goal:2`: `Verdict.goal2 is not declared`",
    "  - FAIL `goals`: `1 of 2 goals proven; unproven: 2`",
  ]);
  const goals = section(text, "## Goals");
  assert.equal(goals.includes(`- Goal 1: **proven**. \`${GOAL_1}\``), true);
  assert.deepEqual(goals.slice(goals.indexOf(`- Goal 2: **unproven**. \`${GOAL_2}\``)), [
    `- Goal 2: **unproven**. \`${GOAL_2}\``,
    "  - Lean statement `Spec.Goal2`, theorem `Verdict.goal2`.",
    "  - Not proven: the proof gate lists it as unproven.",
    "  - Proven to be broken by the wrong version `noCheck`.",
    "",
    "2 goals: 1 proven, 0 false as written, 1 unproven.",
    "",
  ]);
});

test("a goal false as written: reported as such, with what it means, and never as proven or merely unproven", () => {
  const checks = failing(passingChecks("proof"), { "obligation:top": "Verdict.goals_hold is not declared", "obligation:goal:2": "Verdict.goal2 is not declared", goals: "goal 2 is false as written" });
  const verdict = proofVerdict({ verdict: "red", checks, goals: [{ id: 1, status: "proven" }, { id: 2, status: "false as written" }] });
  const { text, notClean } = reportOf({ proof: verdict });
  assert.deepEqual(notClean, ["the proof gate is not green (red)"]);
  const goals = section(text, "## Goals");
  assert.deepEqual(goals.slice(goals.indexOf(`- Goal 2: **false as written**. \`${GOAL_2}\``), -1), [
    `- Goal 2: **false as written**. \`${GOAL_2}\``,
    "  - Lean statement `Spec.Goal2`, theorem `Verdict.goal2`.",
    "  - Lean checked that no implementation can meet this statement as it is written. The goal goes back to the person.",
    "  - Proven to be broken by the wrong version `noCheck`.",
    "",
    "2 goals: 1 proven, 1 false as written, 0 unproven.",
  ]);
});

test("an unchecked answer: reported as unchecked, the evidence gate is red, and nothing is concluded from it in the map", () => {
  const answers = GREEN_ANSWERS.map((entry) => (entry.question === "Q2" && entry.without === null ? { ...entry, answer: "unchecked" as const } : entry));
  const verdict = evidenceVerdict({ verdict: "red", checks: failing(passingChecks("evidence"), { answers: "7 of 8 answers checked; unchecked: Q2 (full machine)" }), answers });
  const { text, notClean } = reportOf({ model: MODEL, evidence: verdict });
  assert.deepEqual(notClean, ["the evidence gate is not green (red)"]);
  assert.match(text, /- Evidence gate: \*\*red\*\*\..* 17 checks, 1 failed\..*\n  - FAIL `answers`: `7 of 8 answers checked; unchecked: Q2 \(full machine\)`\n/);
  const answersSection = section(text, "## Answers in the model");
  assert.equal(answersSection.includes("- Question `Q2`, Lean predicate `Model.Q2`, the sentence `Can the bell ring when the button was never pressed?`: **unchecked**. Lean accepted neither a no certificate nor a yes certificate for it."), true);
  assert.equal(answersSection.some((line) => line.startsWith("- Question `Q1`") && line.includes("**no**")), true);
  // Without the full machine's answer to Q2, no switch can be said to hold up nothing.
  assert.deepEqual(section(text, "## What holds up each answer").slice(9), [
    "- Rule `dedupe`, Lean machine `Model.without_dedupe`, the sentence `the handler remembers that the bell has rung`",
    "  - Holds up `Q1`: the answer for `Model.Q1` is no for `Model.machine` and yes for `Model.without_dedupe`.",
    "  - Not known for `Q2`: the answer for `Model.machine` or the answer for `Model.without_dedupe` was not checked.",
    "- Assumption `genuine`, Lean machine `Model.without_genuine`, the sentence `a press arrives only if the button was really pressed`",
    "  - Not known for `Q2`: the answer for `Model.machine` or the answer for `Model.without_genuine` was not checked.",
    "- Rule `log`, Lean machine `Model.without_log`, the sentence `the handler writes a log line for every call`",
    "  - Not known for `Q2`: the answer for `Model.machine` or the answer for `Model.without_log` was not checked.",
    "",
  ]);
  assert.equal(text.includes("Holds up nothing"), false);
});

test("what was not checked: production code without a tie, untested assumptions, the kernels at the standard level, and that proven means the Lean version", () => {
  const { text } = reportOf({ model: MODEL, evidence: evidenceVerdict() });
  assert.deepEqual(section(text, "## What was not checked"), [
    "## What was not checked",
    "",
    "Proven means the Lean version. The list below is what the words above do not cover.",
    "",
    "- The production code. Lean checked the Lean files of this component and nothing else. No tie exists (there is no `connect/table.json`, step 13): the production code is a separate copy that can drift.",
    `- The assumption \`${ATOMIC}\`: no contract test exists for it, so it rests on trust alone.`,
    `- The assumption \`${WIRE}\`: no contract test exists for it, so it rests on trust alone.`,
    `- The assumption \`${GENUINE}\`: no contract test exists for it, so it rests on trust alone.`,
    "- Whether the trust list is complete. It holds the lines marked `Assumption:` in `Spec.lean`; nothing checks that every hypothesis of a goal carries such a line.",
    "- Whether each Lean statement means what its sentence says. That is for the person to approve at step 5, after the read-back; no tool decides it.",
    "- Anything outside the bounds of the model. Every answer above holds in the model, within the bounds listed with it.",
    "- Whether the Lean names of the model mean what `model.json` says of them: that each question's predicate asks what its sentence asks, that each switch's machine is `Model.machine` with that one rule or assumption removed, and that `Model.machine` has every rule and assumption in place. No tool compares a sentence with its Lean name: that is a person's reading of `Model.lean`.",
    "- The independent kernels, for the proof gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.",
    "- The independent kernels, for the evidence gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.",
    "- Whether the files changed after the verdict files were written. This report reads verdict files; it runs no gate.",
    "",
  ]);
});

test("the paranoid level is shown only when the verdict holds a kernel-independent check that ran and passed", () => {
  const ran = passingChecks("proof").map((check) => (check.id === "kernel-independent" ? { ...check, detail: "lean4lean and nanoda accepted the export" } : check));
  const paranoid = reportOf({ proof: proofVerdict({ level: "paranoid", checks: ran }) }).text;
  assert.match(paranoid, /- Proof gate: \*\*green\*\*\. Level: paranoid \(the independent kernels ran\)\./);
  assert.equal(paranoid.includes("The independent kernels, for the proof gate"), false);

  // The planted wrong input: the word paranoid with the standard level's skipped check.
  const claimed = reportOf({ proof: proofVerdict({ level: "paranoid" }) }).text;
  assert.match(claimed, /Level: standard \(the file says paranoid, but it holds no passing `kernel-independent` check that ran; the independent kernels did not run\)\./);
  assert.equal(claimed.includes("- The independent kernels, for the proof gate: its verdict is of the standard level."), true);
});

test("a paranoid verdict made where Doppio cannot run says so under what was not checked, for the proof and the evidence gate", () => {
  const withDetail = (gate: "proof" | "evidence", detail: string) => passingChecks(gate).map((check) => (check.id === "kernel-independent" ? { ...check, detail } : check));
  const skipped = `lean4lean and nanoda accepted the export; ${DOPPIO_DID_NOT_RUN}`;
  const notChecked = (scenario: Scenario): string[] => section(reportOf(scenario).text, "## What was not checked").filter((line) => line.startsWith("- Doppio"));

  assert.deepEqual(notChecked({ proof: proofVerdict({ level: "paranoid", checks: withDetail("proof", skipped) }) }), ["- Doppio, for the proof gate: it did not run, because it needs x86-64 Linux."]);
  assert.deepEqual(notChecked({ model: MODEL, evidence: evidenceVerdict({ level: "paranoid", checks: withDetail("evidence", skipped) }) }), ["- Doppio, for the evidence gate: it did not run, because it needs x86-64 Linux."]);

  // The planted wrong inputs: a paranoid verdict without those words, and a standard verdict that holds them.
  assert.deepEqual(notChecked({ proof: proofVerdict({ level: "paranoid", checks: withDetail("proof", "lean4lean and nanoda accepted the export") }) }), []);
  assert.deepEqual(notChecked({ proof: proofVerdict({ checks: withDetail("proof", skipped) }) }), []);
});

test("a tie to production is reported as what it is, with what it leaves unchecked", () => {
  const tableJson = JSON.stringify({
    table: 1,
    enums: [],
    inputs: [{ name: "rung", type: "bool" }],
    outputs: [{ name: "ring", type: "bool" }],
    rows: [
      { input: { rung: false }, output: { ring: true } },
      { input: { rung: true }, output: { ring: false } },
    ],
    fallback: null,
  });
  const parsed = parseTable(tableJson);
  assert.ok(parsed.ok);
  const tableLean = renderTableLean(parsed.value);

  const tied = reportOf({ files: { "connect/table.json": tableJson, "Table.lean": tableLean } });
  assert.deepEqual(tied.notClean, []);
  assert.equal(
    section(tied.text, "## What was not checked").includes(
      "- The production code. Lean checked the Lean files of this component and nothing else. One tie exists: `Table.lean` is the text generated from `connect/table.json` (2 rows). Not checked: that the production code reads that same file, that `Impl.lean` builds its handler from the table, and everything the production code does around the table.",
    ),
    true,
  );

  // Stale: the table changed and Table.lean did not. The tie is reported as broken, and the report is not clean.
  const stale = reportOf({ files: { "connect/table.json": tableJson.replace('"ring":true', '"ring":false'), "Table.lean": tableLean } });
  assert.deepEqual(stale.notClean, ["1 problem in the component's files"]);
  assert.equal(
    section(stale.text, "## What was not checked").includes(
      "- The production code. Lean checked the Lean files of this component and nothing else. `connect/table.json` and `Table.lean` do not agree (see the problems section), so the tie between the Lean files and the production code is broken.",
    ),
    true,
  );
  assert.deepEqual(section(stale.text, "## Problems in the component's files").slice(4, 5), ["- `Table.lean is not the text connect/table.json generates (first difference at line 21): run connect.ts table for this component`"]);
});

test("frozen and approval records are reported by their existence, the name by the gate's own line, and a lone record is called incomplete", () => {
  const records = { "frozen.sha256": "x", "approval.json": "{}" };
  const both = reportOf({ files: records }).text;
  assert.equal(
    both.includes(
      "The component holds `frozen.sha256` and `approval.json`. The proof gate's `approval` check reads `approved by a person: 2 goals, 4 frozen files`. The freeze tool records the name it is given, so that line shows what was recorded, not that a person was asked. This report read neither file; whether the goal files are unchanged since is the proof gate's frozen check.",
    ),
    true,
  );
  // The report claims no approval in words of its own: the old sentence is gone.
  assert.equal(both.includes("with an approval on record"), false);

  // A freeze made as a draft reads as a draft: the name is quoted as the gate printed it.
  const draftLine = "approved by sample draft, no person approved it: 2 goals, 4 frozen files";
  const draftChecks = passingChecks("proof").map((check) => (check.id === "approval" ? { ...check, detail: draftLine } : check));
  const draft = reportOf({ files: records, proof: proofVerdict({ checks: draftChecks }) }).text;
  assert.equal(draft.includes(`The proof gate's \`approval\` check reads \`${draftLine}\`.`), true);

  // No verdict whose lines are used: no name is repeated, from anywhere.
  const silent = "The component holds `frozen.sha256` and `approval.json`. Under which name the goals were frozen is not repeated here: this report read neither file, and it has no proof verdict whose `approval` line it may use. The name is in `approval.json`; whether the goal files are unchanged since is the proof gate's frozen check.";
  assert.equal(reportOf({ files: records, proof: "absent" }).text.includes(silent), true);
  const redAtApproval = proofVerdict({ verdict: "red", checks: failing(passingChecks("proof"), { approval: "approval.json is missing: nobody approved these goals" }) });
  const blocked = reportOf({ files: records, proof: redAtApproval }).text;
  assert.equal(blocked.includes(silent), true);
  assert.equal(blocked.includes("approved by"), false);

  const one = reportOf({ files: { "frozen.sha256": "x" } }).text;
  assert.equal(one.includes("The freeze records are incomplete: the component holds `frozen.sha256` but not `approval.json`. No approval by a person can be read from that (step 5)."), true);
});

test("the report is a function of its input: the same files give the same bytes", () => {
  const scenario: Scenario = { model: MODEL, evidence: evidenceVerdict(), files: { "connect/contracts/genuine.test.ts": `// Assumption: ${GENUINE}\n` } };
  // Two separate temp folders, so the text cannot depend on where the files are.
  assert.equal(reportOf(scenario).text, reportOf(scenario).text);
});

test("a yes answer, a model with no switch, no wrong version, no assumption: each is said in words", () => {
  const yes = reportOf({ model: MODEL, evidence: evidenceVerdict({ answers: GREEN_ANSWERS.map((entry) => (entry.question === "Q1" && entry.without === null ? { ...entry, answer: "yes" as const } : entry)) }) }).text;
  assert.equal(
    section(yes, "## Answers in the model").includes(
      "- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **yes**. Checked by Lean: some sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q1` holds (theorem `Certs.Q1_all.answer_yes` in `Certs/Q1_all.lean`).",
    ),
    true,
  );
  // With yes for the full machine and yes without the rule, the rule no longer holds that answer up.
  assert.deepEqual(section(yes, "## What holds up each answer").slice(9, 13), [
    "- Rule `dedupe`, Lean machine `Model.without_dedupe`, the sentence `the handler remembers that the bell has rung`",
    "  - Holds up nothing: a finding for the person. Every question gets the same answer for `Model.without_dedupe` as for `Model.machine`. This is about the model's answers only: whether a proof of a goal rests on this rule is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).",
    "- Assumption `genuine`, Lean machine `Model.without_genuine`, the sentence `a press arrives only if the button was really pressed`",
    "  - Holds up `Q1`: the answer for `Model.Q1` is yes for `Model.machine` and no for `Model.without_genuine`.",
  ]);

  const bare = { ...MODEL, switches: [] };
  const noSwitch = reportOf({ model: bare, evidence: evidenceVerdict({ answers: GREEN_ANSWERS.filter((entry) => entry.without === null) }) });
  assert.deepEqual(noSwitch.notClean, []);
  assert.equal(section(noSwitch.text, "## What holds up each answer").includes("`model.json` lists no rule or assumption to remove, so nothing is known about what holds up an answer."), true);

  const noWrong = reportOf({ wrong: null, proof: proofVerdict({ wrong: [] }) });
  assert.deepEqual(noWrong.notClean, []);
  assert.deepEqual(section(noWrong.text, "## Wrong versions"), ["## Wrong versions", "", "No wrong version is listed (`wrong.json` is absent or empty), so nothing shows that a goal can fail.", ""]);
  assert.equal(section(noWrong.text, "## Goals").filter((line) => line === "  - No wrong version is proven to break this goal, so the goal may say nothing (step 8).").length, 2);

  const input = inputOf({});
  assert.ok(input.contracts !== null);
  const noAssumption = renderReport({ ...input, contracts: { ...input.contracts, assumptions: [] } }).text;
  assert.equal(section(noAssumption, "## Trust list").includes("`Spec.lean` has no `Assumption:` line: the goals name no promise of the outside world."), true);
});

test("the first lines say what the report is, and that it runs no Lean and no gate", () => {
  assert.deepEqual(reportOf({}).text.split("\n").slice(0, 3), [
    "# Report: component `bell`",
    "",
    "This report repeats what the gates decided and what the component's own files say. It runs no Lean and no gate, and it decides nothing. Proven means the Lean version: Lean checked the Lean files of this component, not the code that runs in production.",
  ]);
});

test("characters that hide or reorder text, and C1 controls, from the files and from a verdict reach the report only as escapes", () => {
  const [rlo, pdf, zw, bom, shy, csi, nel] = [0x202e, 0x202c, 0x200b, 0xfeff, 0xad, 0x9b, 0x85].map((point) => String.fromCodePoint(point));
  const model = { ...MODEL, questions: MODEL.questions.map((entry, index) => (index === 0 ? { ...entry, sentence: `Can the bell ring${csi}2J twice${nel}?` } : entry)), bounds: [`one button${csi} and one bell`, "the count of rings stops at two"] };
  const wrong = { wrong: WRONG.wrong.map((entry, index) => (index === 0 ? { ...entry, mistake: `forgets${csi} that the bell has rung` } : entry)) };
  const checks = failing(passingChecks("evidence"), { build: `1 error; first: Model.lean:66:20: error: Type mismatch "ok ${rlo}works${pdf} ${zw}${bom}${shy}"` });
  const { text } = reportOf({ model, wrong, evidence: evidenceVerdict({ verdict: "red", checks }) });
  const hidden = [...text].map((char) => char.codePointAt(0) ?? 0).filter((point) => (point < 0x20 && point !== 0x0a) || (point >= 0x7f && point <= 0x9f) || [0xad, 0x200b, 0x2028, 0x2029, 0x202c, 0x202e, 0x2066, 0x2069, 0xfeff].includes(point));
  assert.deepEqual(hidden.map((point) => point.toString(16)), []);
  assert.equal(text.includes("\\u{202e}works\\u{202c}"), true);
  assert.equal(text.includes("forgets\\u{9b} that the bell has rung"), true);
});
