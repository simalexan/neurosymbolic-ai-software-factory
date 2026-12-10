// The report's first section: what each gate said, and the level it ran at. The connect gate is
// named only for a component that holds an observed step, or when a connect verdict was given.
// A verdict that is red, missing, unusable, stale or self-contradicting is named as that.
import type { GateName } from "../types.ts";
import { failingChecks, shownLevel, type GateState } from "./gate-state.ts";
import { code, plural } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

const TITLE: Readonly<Record<GateName, string>> = { proof: "Proof gate", evidence: "Evidence gate", connect: "Connect gate" };

function levelWords(gate: Extract<GateState, { verdict: unknown }>): string {
  const shown = shownLevel(gate.verdict);
  const meaning = shown.level === "paranoid" ? "the independent kernels ran" : "the independent kernels did not run";
  return `Level: ${shown.level} (${shown.note === null ? meaning : `${shown.note}; ${meaning}`}).`;
}

function facts(gate: Extract<GateState, { verdict: unknown }>): string {
  const failing = failingChecks(gate.verdict).length;
  const checks = `${plural(gate.verdict.checks.length, "check")}, ${failing === 0 ? "none failed" : `${failing} failed`}`;
  return `${levelWords(gate)} Lean ${code(gate.verdict.lean)}. ${checks}. Inputs ${code(gate.verdict.inputs)}.`;
}

function nested(lines: readonly string[]): string[] {
  return lines.map((line) => `  - ${code(line)}`);
}

function gateLines(name: GateName, gate: GateState, applies: boolean): string[] {
  const title = TITLE[name];
  switch (gate.state) {
    case "green":
      return [`- ${title}: **green**. ${facts(gate)}`];
    case "red": {
      const failing = failingChecks(gate.verdict);
      const head = `- ${title}: **red**. ${facts(gate)}`;
      if (failing.length === 0) return [`${head} The file names no failing check.`];
      return [`${head} The failing checks, in the gate's order (read the first one first):`, ...failing.map((check) => `  - FAIL ${code(check.id)}: ${code(check.detail)}`)];
    }
    case "inconsistent":
      return gate.verdict.verdict === "green"
        ? [`- ${title}: **red**. The file says green, but its own lines say otherwise, so it is read as red and no line of it is used:`, ...nested(gate.problems)]
        : [`- ${title}: **red**. The file says red, and its own lines contradict each other, so no line of it is used:`, ...nested(gate.problems)];
    case "stale":
      return [`- ${title}: **no usable verdict**. The file says ${gate.verdict.verdict}, but it does not fit the component's files as they are now, so no line of it is used:`, ...nested(gate.problems)];
    case "unusable":
      return [`- ${title}: **no usable verdict**. The file is not a verdict of the ${name} gate for this component:`, ...nested(gate.problems)];
    case "missing":
      return [`- ${title}: **no verdict**. The verdict file that was named does not exist.`];
    case "not-given":
      if (applies || name === "proof") return [`- ${title}: **no verdict**. No ${name} verdict file was given.`];
      return name === "evidence"
        ? [`- ${title}: **no verdict**. None was given, and the component has no model (no ${code("model.json")}), so there is nothing for this gate to check.`]
        : [];
  }
}

export function verdictsSection(report: ReportFacts): string[] {
  const hasModel = !(report.model.ok && report.model.value === null);
  return [
    "## Verdicts",
    "",
    ...gateLines("proof", report.proofGate, true),
    ...gateLines("evidence", report.evidenceGate, hasModel),
    // The connect gate has a line only for a component that ties its goals to production's observed step.
    ...gateLines("connect", report.connectGate, report.observed.present),
    "",
    "A verdict file is taken to be what the gate wrote. This report did not run a gate, and it did not check that the files are still the ones a verdict was computed from: run the gate again and compare the inputs value.",
  ];
}
