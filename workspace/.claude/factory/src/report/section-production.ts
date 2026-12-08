// "Production's step, as observed": what the connect gate decided about the table the harness
// observed, what the re-run of the harness showed, what was only tested, and what was not checked.
//
// The words are fixed: a goal "holds for production's step as observed at commit X, checked by
// Lean", or with no commit recorded says so. Never that production is proven: Lean checked a
// handler built from the observed table. A status is the connect verdict's own line, lowered when
// the verdict may not be used or its audit line contradicts it, and a "holds" is said of
// production only beside a re-run that passed in the same `make report`.
import { OBSERVED_JSON, type ObservedFile } from "../connect/observed-format.ts";
import { ALPHA_APPROVAL } from "../connect/observed-check.ts";
import { observedBrokenTheorem, observedTheorem } from "../gate/audit-request.ts";
import type { Manifest } from "../types.ts";
import { observedOf, type GateState } from "./gate-state.ts";
import { code, listOf, plural } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

/** Past this many rows the table is not printed, only counted. */
const MAX_ROWS_SHOWN = 64;
const HANDLER = "Observed.handler";

/** "at commit `X`", or the plain statement that none was recorded; `why` adds the reason. */
export function observedAt(file: ObservedFile, why = false): string {
  if (file.production.commit !== null) return `at commit ${code(file.production.commit)}`;
  return why ? "with no commit recorded (no repository around the adapter, or no commit yet)" : "with no commit recorded";
}

function rerunPassed(report: ReportFacts): boolean {
  return report.rerun.kind === "pass";
}

function goalLine(report: ReportFacts, file: ObservedFile | null, goal: Manifest["goals"][number]): string {
  const { status, why } = observedOf(report.connectGate, goal.id);
  const statement = code(`${goal.statement} ${HANDLER}`);
  if (status === "holds") {
    const theorem = `theorem ${code(observedTheorem(goal.id))} states ${statement}`;
    if (file !== null && rerunPassed(report)) return `- Goal ${goal.id}: **holds for production's step as observed ${observedAt(file)}, checked by Lean** (${theorem}).`;
    return `- Goal ${goal.id}: Lean checked that it holds for the table in ${code(OBSERVED_JSON)} (${theorem}). **Nothing is said of production**: the re-run of the harness did not reproduce that table for this report.`;
  }
  if (status === "broken") {
    const theorem = `theorem ${code(observedBrokenTheorem(goal.id))} states ${code(`Not (${goal.statement} ${HANDLER})`)}`;
    if (file === null || !rerunPassed(report)) {
      return `- Goal ${goal.id}: Lean checked that the table in ${code(OBSERVED_JSON)} breaks it (${theorem}). **Nothing is said of production**: the re-run of the harness did not reproduce that table for this report.`;
    }
    return `- Goal ${goal.id}: **broken by production's step as observed ${observedAt(file)}**: Lean checked that the observed table breaks it (${theorem}). A finding about production; the table and the histories production answered follow.`;
  }
  return `- Goal ${goal.id}: **unproven** for production's step as observed: ${why ?? "the connect gate lists it as unproven"}.`;
}

function stateName(file: ObservedFile, id: number): string {
  const state = file.states[id];
  return state === undefined ? code(String(id)) : `${code(`s${id}`)} ${code(JSON.stringify(state.abstract))}`;
}

function tableLines(file: ObservedFile): string[] {
  const head = `The observed table, which ${code(HANDLER)} is (${plural(file.rows.length, "row")}; state ${code("s0")} is production's initial record under the abstraction):`;
  if (file.rows.length > MAX_ROWS_SHOWN) return [`The observed table has ${plural(file.rows.length, "row")}, more than this report prints: read ${code(OBSERVED_JSON)}.`];
  return [
    head,
    "",
    ...file.rows.map((row) =>
      "throws" in row
        ? `- From ${stateName(file, row.state)}, the call ${code(row.call)}: production threw ${code(row.throws)}.`
        : `- From ${stateName(file, row.state)}, the call ${code(row.call)}: to ${stateName(file, row.next)}, answering ${code(row.response)}.`,
    ),
  ];
}

function traceLines(file: ObservedFile): string[] {
  if (file.traces.length === 0) return [];
  return [
    "Histories the harness replayed on production from its own initial record, with what production answered:",
    "",
    ...file.traces.map((trace) => `- ${code(trace.source)}: ${code(trace.calls.join(", "))} answered ${code(trace.responses.join(", "))}.`),
  ];
}

function rerunLines(report: ReportFacts, file: ObservedFile | null): string[] {
  const rerun = report.rerun;
  switch (rerun.kind) {
    case "pass":
      return [
        `Re-run: the harness ran again for this report and wrote ${code(OBSERVED_JSON)} byte for byte: ${code(rerun.line)}.${file !== null && file.production.commit === null ? " No commit ties that run to a version of the code: it is the working tree as it was." : ""}`,
        ...(rerun.notes.length === 0 ? [] : ["", ...rerun.notes.map((note) => `- ${code(note)}`)]),
      ];
    case "fail":
      return [`Re-run: **failed**. The harness, run again for this report, did not write ${code(OBSERVED_JSON)} byte for byte, so the table may not be what production does:`, "", ...rerun.failures.map((line) => `- ${code(line)}`)];
    case "unusable":
      return [`Re-run: **no usable result**. The lines given for it are not a re-run of this ${code(OBSERVED_JSON)}: ${code(rerun.problem)}.`];
    case "missing":
      return ["Re-run: **no result**. The file named for it does not exist."];
    case "not-given":
      return ["Re-run: **not run** for this report. Without it, the connect gate's verdict says what Lean checked about a file, and nothing about production."];
  }
}

function counts(values: readonly number[]): string {
  const low = Math.min(...values);
  const high = Math.max(...values);
  return low === high ? String(low) : `${low} to ${high}`;
}

function testedLines(file: ObservedFile): string[] {
  const records = counts(file.states.map((state) => state.concretizations));
  const messages = listOf(file.calls.map((call) => `${code(call.name)} from ${call.concretizations}`));
  return [
    "Tested, not proven:",
    "",
    `- Each of the ${plural(file.states.length, "abstract state")} was run from ${records} production ${records === "1" ? "record" : "records"}, with each call's production messages (${messages}), every step twice; every run of one abstract state and call gave the same next abstract state and response.`,
    `- Every history of up to ${file.histories.depth} calls, from production's own initial record: ${plural(file.histories.runs, "step")}, each the step of the table.`,
    ...(file.traces.length === 0 ? [] : [`- ${file.traces.length} ${file.traces.length === 1 ? "history" : "histories"} named in the adapter (the wrong versions' and the certificates' histories, which Lean checked against the Lean side), replayed the same way.`]),
  ];
}

function notCheckedLines(file: ObservedFile | null): string[] {
  return [
    "Not checked:",
    "",
    "- Production records that the abstraction maps to these states and the harness never ran: whatever the abstraction hides, beyond the records and histories above.",
    "- The code around the step: reading the input, storing the record, acting on the response.",
    "- The harness itself, and that the adapter calls production's own step and not a copy.",
    "- Whether the abstraction says what the person who approved it thinks it says.",
    file !== null && file.production.commit === null
      ? "- Which version of the code was observed: no commit was recorded, so nothing ties the table to one."
      : "- Whether the commit observed is the one that is deployed.",
  ];
}

function approvalLine(report: ReportFacts, file: ObservedFile | null): string {
  const approval = report.observed.approval;
  const adapter = approval === null ? `no adapter is approved (${code(ALPHA_APPROVAL)} is missing or not one line)` : `the adapter ${code(approval.path)}, which ${code(ALPHA_APPROVAL)} approves by its SHA-256 ${code(approval.sha256)}`;
  const gate: GateState = report.connectGate;
  const line = "verdict" in gate && (gate.state === "green" || (gate.state === "red" && gate.blocked === null)) ? gate.verdict.checks.find((check) => check.id === "approval" && check.ok) : undefined;
  const approved = line === undefined ? "" : ` The connect gate's ${code("approval")} check reads ${code(line.detail)}; the freeze tool records the name it is given.`;
  if (file === null) return `The table ${code(OBSERVED_JSON)} could not be read (see the problems section). The abstraction: ${adapter}.${approved}`;
  return `The table ${code(OBSERVED_JSON)}, written by the harness ${observedAt(file, true)}: ${plural(file.states.length, "abstract state")}, ${plural(file.calls.length, "call")}, ${plural(file.rows.length, "row")}. The abstraction: ${adapter}; the harness ran one with SHA-256 ${code(file.production.alpha)}.${approved}`;
}

/** The section, or nothing for a component that does not tie its goals to production's observed step. */
export function productionSection(report: ReportFacts): string[] {
  if (!report.observed.present && report.connect.kind === "not-given") return [];
  const file = report.observed.file;
  const goals = report.manifest.ok ? report.manifest.value.goals : [];
  const lines = goalsLines(report, file, goals);
  const broken = goals.some((goal) => observedOf(report.connectGate, goal.id).status === "broken");
  const sections: string[][] = [
    [
      "## Production's step, as observed",
      "",
      "What production's own decision code did when the harness ran it through the abstraction a person approves, and what Lean checked about that table. Lean checked a handler built from the observed table, not the code that runs in production.",
      "",
      approvalLine(report, file),
      "",
      ...lines,
    ],
    rerunLines(report, file),
    ...(file !== null && broken ? [tableLines(file), traceLines(file)] : []),
    file === null ? [] : testedLines(file),
    notCheckedLines(file),
  ].filter((part) => part.length > 0);
  return sections.flatMap((part, index) => (index === 0 ? part : ["", ...part]));
}

function goalsLines(report: ReportFacts, file: ObservedFile | null, goals: readonly Manifest["goals"][number][]): string[] {
  if (goals.length === 0) return ["No goal can be listed: factory.json could not be read."];
  return goals.map((goal) => goalLine(report, file, goal));
}
