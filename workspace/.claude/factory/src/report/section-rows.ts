// The rows the person answered blind before the freeze, as the proof gate's `rows` line reports
// them on this run. Like every section, it repeats a gate's line and reads no record: what a row
// is and how it was answered is in approval.json, which the gate decided again.
import { code } from "./markdown.ts";
import type { GateState } from "./gate-state.ts";
import type { ReportFacts } from "./report-input.ts";

function linesAreUsed(gate: GateState): gate is Extract<GateState, { state: "green" | "red" }> {
  return gate.state === "green" || (gate.state === "red" && gate.blocked === null);
}

export const ROWS_HEADING = "## Behaviour the person checked";

export function rowsSection(report: ReportFacts): string[] {
  const gate = report.proofGate;
  const lines = [ROWS_HEADING, ""];
  if (!linesAreUsed(gate)) return [...lines, "No usable proof verdict, so nothing is said here about the rows answered before the freeze."];
  const line = gate.verdict.checks.find((check) => check.id === "rows");
  if (line === undefined) return [...lines, "The proof verdict has no rows line, so nothing is said here about the rows answered before the freeze."];
  const bound = /up to ([0-9]+) calls/.exec(line.detail)?.[1];
  lines.push(
    "Before the freeze, each goal was cleared through rows: concrete behaviours, a world, the calls in order and the answers, that were answered blind (\"should this happen?\") and compared with Lean by a tool, never by a model. The proof gate decided every frozen row again on this run, from the frozen goals.",
    "",
    `- The gate's ${code("rows")} check ${line.ok ? "passed" : "failed"}: ${code(line.detail)}`,
    '- "Forbidden by goal N" is a theorem: every implementation that gives that behaviour breaks goal N.',
    `- "Allowed" is checked up to ${bound ?? "a bound of"} calls only: some implementation that gives the behaviour meets every goal cleared through rows on every history of at most ${bound ?? "that many"} calls. Longer histories are not checked.`,
    "- An answer or a choice marked as an agent's draft was not given by a person.",
  );
  if (line.detail.includes("kept after a mismatch")) lines.push("- Where the Lean was kept after a mismatch, the person saw Lean's verdict and chose it over their first answer; the sentence was not required to change.");
  if (line.detail.includes("approved without rows")) lines.push("- A goal approved without rows was cleared by that choice alone: no row was asked about it, and only its reading, which may only block, speaks for it.");
  return lines;
}
