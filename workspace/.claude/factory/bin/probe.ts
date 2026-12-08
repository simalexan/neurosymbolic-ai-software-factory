// The probe: before proving, tests each goal that has a check in Check.lean on the implementation,
// on the implementation with each rule removed and on each wrong version, over every history up to
// a bound, in compiled Lean in a scratch tree; turns each counterexample into a theorem Lean
// checks. Never a verdict: "no counterexample" is the tool's claim, and the gate reads nothing of
// this tool's output.
//
// Usage: node .claude/factory/bin/probe.ts <component> [--bound <k>] [--handler <LeanName>]... [--keep] [--components-dir <dir>]
//   --bound    the longest history tried (default 6, at most 16)
//   --handler  one more implementation to probe, by its Lean name; may be given more than once
// Exit: 0 nothing refuted for the implementation; 1 the implementation breaks a goal, a
//       counterexample did not check, or the probe could not run on the component's files;
//       2 usage or no such component.
import { couldNotRun, locate, printed, type Outcome } from "../src/readback/args.ts";
import { defaultPaths } from "../src/gate/run-gate.ts";
import { DEFAULT_PROBE_BOUND, MAX_PROBE_BOUND, probe } from "../src/rows/probe.ts";
import { isDotted } from "../src/rows/vocab.ts";

const TOOL = "probe";

export const USAGE = "usage: probe.ts <component> [--bound <k>] [--handler <LeanName>]... [--keep] [--components-dir <dir>]\n";

const usage: Outcome = { code: 2, stdout: "", stderr: USAGE };

export function run(argv: readonly string[]): Outcome {
  let component: string | undefined;
  let bound = DEFAULT_PROBE_BOUND;
  let boundGiven = false;
  let keep = false;
  let componentsDir: string | undefined;
  const extra: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    const value = argv[i + 1];
    if (arg === "--bound" && value !== undefined && !boundGiven && /^(?:0|[1-9][0-9]?)$/.test(value)) {
      bound = Number(value);
      boundGiven = true;
      i += 1;
    } else if (arg === "--handler" && value !== undefined && isDotted(value)) {
      extra.push(value);
      i += 1;
    } else if (arg === "--keep" && !keep) keep = true;
    else if (arg === "--components-dir" && value !== undefined && componentsDir === undefined) {
      componentsDir = value;
      i += 1;
    } else if (arg.startsWith("-") || component !== undefined) return usage;
    else component = arg;
  }
  if (component === undefined || bound > MAX_PROBE_BOUND) return usage;
  const located = locate(TOOL, component, componentsDir);
  if (!located.ok) return located.outcome;
  const outcome = probe(component, defaultPaths(componentsDir), { bound, keep, extra });
  return printed(outcome.code, outcome.lines);
}

export function main(argv: readonly string[]): number {
  let outcome: Outcome;
  try {
    outcome = run(argv);
  } catch (error) {
    // One controlled line: a stack trace would carry absolute paths.
    outcome = couldNotRun(TOOL, `stopped on an unexpected error (${error instanceof Error ? error.name : "unknown"})`);
  }
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
