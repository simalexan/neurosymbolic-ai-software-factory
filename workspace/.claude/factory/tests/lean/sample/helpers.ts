// Shared by the Lean-running tests of the shipped sample and of the templates: a gate run on a
// component in a throw-away components folder, through the gate's own command-line code, with
// its transient directory inside the test's folder. Nothing is built in the workspace.
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { run } from "../../../bin/gate.ts";
import { parseVerdict } from "../../../src/report/verdict-file.ts";
import type { Check, GateName, Verdict } from "../../../src/types.ts";
import { listFiles } from "../../../src/util/paths.ts";

export type GateRun = {
  readonly code: number;
  readonly stdout: string;
  /** The verdict file, read back with the report's strict reader. */
  readonly verdict: Verdict;
  readonly verdictFile: string;
};

/** Runs `body` with FACTORY_TRANSIENT_DIR pointing into the test's own folder. */
export function withTransient<T>(transient: string, body: () => T): T {
  const before = process.env["FACTORY_TRANSIENT_DIR"];
  process.env["FACTORY_TRANSIENT_DIR"] = transient;
  try {
    return body();
  } finally {
    if (before === undefined) delete process.env["FACTORY_TRANSIENT_DIR"];
    else process.env["FACTORY_TRANSIENT_DIR"] = before;
  }
}

/** One gate at the standard level. `scratch` takes the verdict file and the gate's temporary tree. */
export function runGate(gate: GateName, component: string, componentsDir: string, scratch: string, label: string = gate): GateRun {
  const verdictFile = join(scratch, `${component}.${label}.json`);
  return withTransient(join(scratch, "transient"), () => {
    const outcome = run([gate, component, "--components-dir", componentsDir, "--json", verdictFile]);
    if (outcome.code === 2) throw new Error(`the gate could not run: ${outcome.stderr}`);
    const parsed = parseVerdict(readFileSync(verdictFile, "utf8"), { component, gate });
    if (!parsed.ok) throw new Error(`the verdict file is not one the report accepts: ${parsed.problems.join("; ")}`);
    return { code: outcome.code, stdout: outcome.stdout, verdict: parsed.value, verdictFile };
  });
}

export function check(verdict: Verdict, id: string): Check {
  const found = verdict.checks.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`no check ${id} among: ${verdict.checks.map((candidate) => candidate.id).join(", ")}`);
  return found;
}

export function failing(verdict: Verdict): string[] {
  return verdict.checks.filter((candidate) => !candidate.ok).map((candidate) => candidate.id);
}

/** The last line a gate printed. */
export function lastLine(stdout: string): string {
  return stdout.trimEnd().split("\n").at(-1) ?? "";
}

/** Copies a component folder file by file. Dot-entries (a `.lake` somebody left) are not copied, as the gate would not read them. */
export function copyComponent(from: string, to: string): void {
  for (const file of listFiles(from, "")) {
    mkdirSync(dirname(join(to, file)), { recursive: true });
    cpSync(join(from, file), join(to, file));
  }
}

/** The answers of an evidence verdict as `<question> <switch or all>: <answer>` lines, in the verdict's order. */
export function answerLines(verdict: Verdict): string[] {
  return verdict.answers.map((answer) => `${answer.question} ${answer.without ?? "all"}: ${answer.answer}`);
}
