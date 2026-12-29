// "What was not checked": the part of the report that keeps the rest honest. Every line names
// something a reader might take as covered and says that it is not.
import { TABLE_JSON } from "../connect/table-format.ts";
import { TABLE_LEAN } from "../connect/table-lean.ts";
import { DOPPIO_DID_NOT_RUN } from "../gate/doppio.ts";
import type { GateName } from "../types.ts";
import { shownLevel, type GateState } from "./gate-state.ts";
import { code, plural } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

function productionCode(report: ReportFacts): string {
  const observed = report.observed.present
    ? ` Its observed step is tied: Lean checked the goals for a handler built from what production's own step did in the harness, within what the section "Production's step, as observed" lists as tested and as not checked.`
    : "";
  const head = report.observed.present
    ? "The production code beyond its observed step. Lean checked the Lean files of this component, the handler generated from the observed table among them, and nothing else."
    : "The production code. Lean checked the Lean files of this component and nothing else.";
  const table = report.table;
  if (!table.ok) return `${head}${observed} ${code(TABLE_JSON)} and ${code(TABLE_LEAN)} do not agree (see the problems section), so the tie between the Lean files and the production code is broken.`;
  if (table.table === null) return report.observed.present ? `${head}${observed}` : `${head} No tie exists (there is no ${code(TABLE_JSON)}, step 13): the production code is a separate copy that can drift.`;
  return `${head}${observed} One tie exists: ${code(TABLE_LEAN)} is the text generated from ${code(TABLE_JSON)} (${plural(table.table.rows.length, "row")}). Not checked: that the production code reads that same file, that ${code("Impl.lean")} builds its handler from the table, and everything the production code does around the table.`;
}

function kernels(name: GateName, gate: GateState): string[] {
  if (!("verdict" in gate)) return [];
  if (shownLevel(gate.verdict).level !== "paranoid") return [`The independent kernels, for the ${name} gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.`];
  const skipped = gate.verdict.checks.some((check) => check.id === "kernel-independent" && check.detail.includes(DOPPIO_DID_NOT_RUN));
  return skipped ? [`Doppio, for the ${name} gate: it did not run, because it needs x86-64 Linux.`] : [];
}

function withoutVerdict(name: GateName, gate: GateState, applies: boolean): string[] {
  if (!applies || gate.state === "green" || gate.state === "red") return [];
  return [`Everything the ${name} gate checks: this report has no usable ${name} verdict.`];
}

export function notCheckedSection(report: ReportFacts): string[] {
  const hasModel = report.model.ok && report.model.value !== null;
  const items: string[] = [productionCode(report)];

  if (report.contracts !== null) {
    for (const entry of report.contracts.assumptions) {
      if (entry.tests.length === 0) items.push(`The assumption ${code(entry.sentence)}: no contract test exists for it, so it rests on trust alone.`);
    }
    if (report.contracts.assumptions.some((entry) => entry.tests.length > 0)) {
      items.push("Whether any contract test passes. Contract tests run against the real service; neither the gate nor this report runs them. A listed test file shows that a test exists.");
    }
  }
  items.push(
    `Whether the trust list is complete. It holds the lines marked ${code("Assumption:")} in ${code("Spec.lean")}; nothing checks that every hypothesis of a goal carries such a line.`,
    "Whether each Lean statement means what its sentence says. That is for the person to approve at step 5, after the read-back; no tool decides it.",
  );
  if (report.model.ok && report.model.value !== null) {
    const machine = code(report.model.value.machine);
    items.push(
      "Anything outside the bounds of the model. Every answer above holds in the model, within the bounds listed with it.",
      `Whether the Lean names of the model mean what ${code("model.json")} says of them: that each question's predicate asks what its sentence asks, that each switch's machine is ${machine} with that one rule or assumption removed, and that ${machine} has every rule and assumption in place. No tool compares a sentence with its Lean name: that is a person's reading of ${code("Model.lean")}.`,
    );
  }
  const hasObserved = report.observed.present;
  items.push(...kernels("proof", report.proofGate), ...kernels("evidence", report.evidenceGate), ...(hasObserved ? kernels("connect", report.connectGate) : []));
  items.push(...withoutVerdict("proof", report.proofGate, true), ...withoutVerdict("evidence", report.evidenceGate, hasModel), ...withoutVerdict("connect", report.connectGate, hasObserved));
  items.push("Whether the files changed after the verdict files were written. This report reads verdict files; it runs no gate.");

  return [
    "## What was not checked",
    "",
    "Proven means the Lean version. The list below is what the words above do not cover.",
    "",
    ...items.map((item) => `- ${item}`),
  ];
}
