// Step 5 of the factory: the person approves the statements, and the goal files are frozen by hash.
//
// Usage: node .claude/factory/bin/freeze.ts <component> --approved-by <name> [--draft-answers] [--components-dir <dir>]
//        node .claude/factory/bin/freeze.ts <component> --thaw --approved-by <name> [--components-dir <dir>]
//
// Freeze refuses unless factory.json parses, goals.md and world.md agree word for word with
// Spec.lean, the folder holds only what a component may hold, the scan finds nothing banned in
// Spec.lean, `read-back.ts status` reports nothing blocking, and the behaviour rows clear every
// goal: Lean decides each row in a scratch tree (the one step of the freeze that runs Lean), each
// answer agrees or the person chose, and every goal is cleared through rows or approved without
// them. An answer, a choice or an approval without rows that an agent gave as a draft is refused
// unless --draft-answers (`make freeze DRAFT=1`). It then writes rows.json, approval.json and
// frozen.sha256. A component that is already frozen is refused: thaw it first.
// --thaw removes frozen.sha256 and approval.json, so that a changed goal can go back to the person.
//
// Exit: 0 frozen, or thawed; 1 refused, and every refusal says who acts next;
//       2 usage error, no such component, or the records could not be written.
//
// frozen.sha256 and approval.json are written by this tool and by nothing else; rows.json by this
// tool and rows.ts. The name given to --approved-by is recorded as given: that a person was asked
// is the guard hook's business.
import { couldNotRun, locate, printed, splitArgs, type Outcome } from "../src/readback/args.ts";
import { freezeComponent, thawComponent } from "../src/readback/freeze.ts";
import { defaultPaths, type GatePaths } from "../src/gate/run-gate.ts";
import { checkRows, type RowsCheck } from "../src/rows/check.ts";
import { LOCK_MESSAGE, withLock } from "../src/readback/lock.ts";
import { nameProblem } from "../src/readback/text.ts";

const TOOL = "freeze";

export const USAGE = [
  "usage: freeze.ts <component> --approved-by <name> [--draft-answers] [--components-dir <dir>]",
  "       freeze.ts <component> --thaw --approved-by <name> [--components-dir <dir>]",
  "",
].join("\n");

/** How the freeze has Lean decide the rows: src/rows/check.ts. The fast tests pass a stand-in, since they run no Lean; the command line cannot. */
export type RowsDecider = (dir: string, component: string, paths: GatePaths) => RowsCheck;

export function run(argv: readonly string[], decideRows: RowsDecider = (dir, component, paths) => checkRows(dir, component, paths)): Outcome {
  const args = splitArgs(argv, ["--thaw", "--draft-answers"], ["--approved-by", "--components-dir"]);
  const component = args?.words[0];
  const approvedBy = args?.options.get("--approved-by");
  if (args === null || component === undefined || args.words.length !== 1 || approvedBy === undefined) return { code: 2, stdout: "", stderr: USAGE };
  if (args.flags.has("--thaw") && args.flags.has("--draft-answers")) return { code: 2, stdout: "", stderr: USAGE };
  const problem = nameProblem(approvedBy);
  if (problem !== null) return couldNotRun(TOOL, `the name given to --approved-by ${problem}`);
  const located = locate(TOOL, component, args.options.get("--components-dir"));
  if (!located.ok) return located.outcome;

  // Held from the first check to the last write, so that no reading is recorded halfway through an approval.
  const locked = withLock(located.dir, (): Outcome => {
    if (args.flags.has("--thaw")) {
      const thaw = thawComponent(located.dir, component, approvedBy);
      return printed(thaw.thawed ? 0 : 1, thaw.lines);
    }
    const paths = defaultPaths(args.options.get("--components-dir"));
    const freeze = freezeComponent(located.dir, component, approvedBy, {
      draftAnswers: args.flags.has("--draft-answers"),
      rows: (dir, name) => decideRows(dir, name, paths),
    });
    return printed(freeze.frozen ? 0 : freeze.broken ? 2 : 1, freeze.lines);
  });
  return locked.held ? locked.value : couldNotRun(TOOL, LOCK_MESSAGE);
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
  process.exitCode = await main(process.argv.slice(2));
}
