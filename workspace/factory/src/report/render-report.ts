// REPORT.md: what the gates decided and what the component's own files say, in a fixed order.
//
// CLAIM. The text is a function of the component's files, the verdict files and the lines of the
// observed re-run, and of nothing else: no date, no duration, no path outside the component, no word from an agent. Run twice on
// the same files it gives the same bytes. It never states more than a verdict file does: see
// gate-state.ts for when a verdict's line is used and section-goals.ts for what "proven" means.
//
// WHAT IT IS NOT. The report is not a gate. It runs no Lean and checks no proof; it cannot tell a
// verdict file the gate wrote from one written by hand in the same form; and it does not know
// whether the files changed after a verdict was written. It says all three in its own text.
import { checkClaims, formatFinding } from "../claims/check-claims.ts";
import { code, plural } from "./markdown.ts";
import { fileProblems, withGateStates, type ReportFacts, type ReportInput } from "./report-input.ts";
import { goalsSection, wrongVersionsSection } from "./section-goals.ts";
import { answersSection, mapSection } from "./section-model.ts";
import { notCheckedSection } from "./section-not-checked.ts";
import { productionSection } from "./section-production.ts";
import { rowsSection } from "./section-rows.ts";
import { trustListSection } from "./section-trust.ts";
import { verdictsSection } from "./section-verdicts.ts";

export const REPORT_FILE = "REPORT.md";

export type Report = {
  /** The exact text of REPORT.md. */
  text: string;
  /**
   * Why the report is not a clean one: a gate that is not green, a verdict that is missing or not
   * usable, a problem in the component's files. Empty when there is none. A missing contract
   * test, a missing tie to production and a switch that holds up nothing are never listed here:
   * they are findings the report states, not failures.
   */
  notClean: string[];
};

function problemsSection(problems: readonly string[]): string[] {
  if (problems.length === 0) return [];
  return ["## Problems in the component's files", "", "Found while reading the files for this report. A gate run on these files reports them too.", "", ...problems.map((problem) => `- ${code(problem)}`)];
}

function notCleanReasons(report: ReportFacts, problems: readonly string[]): string[] {
  const reasons: string[] = [];
  if (report.proofGate.state !== "green") reasons.push(`the proof gate is not green (${report.proofGate.state})`);
  const noModel = report.model.ok && report.model.value === null;
  // With no model there is nothing for the evidence gate to say, and saying nothing is clean.
  if (report.evidenceGate.state !== "green" && !(noModel && report.evidenceGate.state === "not-given")) reasons.push(`the evidence gate is not green (${report.evidenceGate.state})`);
  // A component that ties its goals to production's observed step needs the connect gate green and
  // the re-run passed; a component without one needs neither.
  if (report.observed.present || report.connect.kind !== "not-given") {
    if (report.connectGate.state !== "green") reasons.push(`the connect gate is not green (${report.connectGate.state})`);
    if (report.rerun.kind !== "pass") reasons.push(`the observed re-run did not pass (${report.rerun.kind})`);
  }
  if (problems.length > 0) reasons.push(`${plural(problems.length, "problem")} in the component's files`);
  return reasons;
}

/** The report for `input`. Pure: the same input gives the same text. */
export function renderReport(input: ReportInput): Report {
  const report = withGateStates(input);
  const problems = fileProblems(input);
  const sections = [
    [
      `# Report: component ${code(report.component)}`,
      "",
      "This report repeats what the gates decided and what the component's own files say. It runs no Lean and no gate, and it decides nothing. Proven means the Lean version: Lean checked the Lean files of this component, not the code that runs in production.",
    ],
    verdictsSection(report),
    problemsSection(problems),
    goalsSection(report),
    rowsSection(report),
    wrongVersionsSection(report),
    trustListSection(report),
    answersSection(report),
    mapSection(report),
    productionSection(report),
    notCheckedSection(report),
  ].filter((section) => section.length > 0);
  const text = `${sections.map((section) => section.join("\n")).join("\n\n")}\n`;
  return { text, notClean: notCleanReasons(report, problems) };
}

/**
 * The claims findings of a report text, as lines. The report writes every string from a file as a
 * code span, so this list is empty by construction; the bin still checks, and refuses to write a
 * report that fails, so a mistake in this file cannot put an overstatement into a REPORT.md.
 */
export function claimsProblems(text: string): string[] {
  return checkClaims(text).map((finding) => formatFinding(REPORT_FILE, finding));
}
