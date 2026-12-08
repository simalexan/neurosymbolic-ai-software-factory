// Writes a component's REPORT.md (step 15) from verdict files and the component's own files.
// Usage: node .claude/factory/bin/report.ts <component> --proof <verdict.json> [--evidence <verdict.json>]
//                                           [--connect <verdict.json>] [--rerun <file>] [--stdout] [--components-dir <dir>]
//   --proof     the file the proof gate wrote with --json. Required; a file that does not exist is reported as a missing verdict.
//   --evidence  the file the evidence gate wrote with --json. Leave it out for a component with no model.
//   --connect   the file the connect gate wrote with --json. Leave it out for a component with no observed step.
//   --rerun     the lines `observe.ts <component> --check` printed: the re-run of the production harness.
//   --stdout    print the report and write nothing.
// Exit:  0 the report was made and is clean: every gate it needs is green, the re-run passed where there is an
//          observed step, and the component's files have no problem;
//        1 the report was made and says that something is red, missing, unusable or disagrees;
//        2 usage, no such component, or the report could not be written.
//
// The report is not a gate: it runs no Lean and repeats what the verdict files say. It never says
// more than they do. The same files give the same bytes: no date, no duration, no absolute path.
import { lstatSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { locateComponent, splitArgs } from "../src/report/component-arg.ts";
import { claimsProblems, renderReport, REPORT_FILE } from "../src/report/render-report.ts";
import { loadReportInput } from "../src/report/report-input.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: report.ts <component> --proof <verdict.json> [--evidence <verdict.json>] [--connect <verdict.json>] [--rerun <file>] [--stdout] [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

/** True when something other than a regular file sits where REPORT.md goes: the report is never written through a symlink. */
function blocked(path: string): boolean {
  try {
    return !lstatSync(path).isFile();
  } catch {
    return false;
  }
}

export function run(argv: readonly string[]): Outcome {
  const args = splitArgs(argv, ["--stdout"], ["--proof", "--evidence", "--connect", "--rerun", "--components-dir"]);
  const component = args?.words[0];
  const proofPath = args?.options.get("--proof");
  if (args === null || component === undefined || args.words.length !== 1 || proofPath === undefined) return { code: 2, stdout: "", stderr: USAGE };
  const located = locateComponent("report", component, args.options.get("--components-dir"));
  if (!located.ok) return { code: 2, stdout: "", stderr: located.stderr };

  const sources = { proof: proofPath, evidence: args.options.get("--evidence"), connect: args.options.get("--connect"), rerun: args.options.get("--rerun") };
  const report = renderReport(loadReportInput(located.dir, component, sources));
  const overstated = claimsProblems(report.text);
  if (overstated.length > 0) {
    // Cannot happen while every string from a file is written as a code span. If it does, no report is better than this one.
    return { code: 2, stdout: "", stderr: `report: the report fails the claims check and was not written\n${overstated.map((line) => `${line}\n`).join("")}` };
  }
  const code: ExitCode = report.notClean.length === 0 ? 0 : 1;
  const summary = [...report.notClean.map((reason) => `not clean: ${reason}`), report.notClean.length === 0 ? "REPORT clean" : "REPORT not clean"].map((line) => `${line}\n`).join("");

  if (args.flags.has("--stdout")) return { code, stdout: report.text, stderr: summary };
  const target = join(located.dir, REPORT_FILE);
  if (blocked(target)) return { code: 2, stdout: "", stderr: `report: ${component}/${REPORT_FILE} is not a regular file; nothing was written\n` };
  try {
    writeFileSync(target, report.text);
  } catch {
    return { code: 2, stdout: "", stderr: `report: ${component}/${REPORT_FILE} cannot be written\n` };
  }
  return { code, stdout: `wrote ${component}/${REPORT_FILE}\n${summary}`, stderr: "" };
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
