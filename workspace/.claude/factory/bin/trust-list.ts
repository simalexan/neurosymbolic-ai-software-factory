// Prints the trust list of a component: every `Assumption:` line of Spec.lean with the declaration
// it sits above, then every `Bound:` line. The proofs hold only if the assumptions do; Lean does
// not check them.
// Usage: node .claude/factory/bin/trust-list.ts <component> [--components-dir <dir>]
// Prints `assumption|bound <declaration> (Spec.lean line N): <sentence>` per line, then a count.
// Exit:  0 the list was printed; 1 Spec.lean is missing or does not follow the comment grammar;
//        2 usage, or no such component.
//
// The list is the lines the Spec marks. Nothing checks that every hypothesis of a goal has one.
import { locateComponent, splitArgs } from "../src/report/component-arg.ts";
import { plural } from "../src/report/markdown.ts";
import { readTrustList, trustListLines } from "../src/report/trust-list.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: trust-list.ts <component> [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

export function run(argv: readonly string[]): Outcome {
  const args = splitArgs(argv, [], ["--components-dir"]);
  const component = args?.words[0];
  if (args === null || component === undefined || args.words.length !== 1) return { code: 2, stdout: "", stderr: USAGE };
  const located = locateComponent("trust-list", component, args.options.get("--components-dir"));
  if (!located.ok) return { code: 2, stdout: "", stderr: located.stderr };

  const list = readTrustList(located.dir);
  const lines = list.ok
    ? [...trustListLines(list.value), `TRUST-LIST ${plural(list.value.assumptions.length, "assumption")}, ${plural(list.value.bounds.length, "bound")}`]
    : [...list.problems.map((problem) => `FAIL spec ${problem}`), `TRUST-LIST fail (${plural(list.problems.length, "problem")})`];
  return { code: list.ok ? 0 : 1, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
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
