// Behaviour rows: concrete behaviours the person answers blind, "should this happen?", that Lean
// decides from the goals and a tool compares. Before the freeze; a goal is cleared only through
// them, or by the person's choice to approve it without rows.
//
// Usage: node .claude/factory/bin/rows.ts <subcommand> <component> ...
//   generate <component> [--bound <n>] [--per-goal <k>]
//       Builds Spec and Check in a scratch tree, has compiled Lean list every history up to n calls
//       (default 4, at most 8), and adds the rows to ask to rows.json, unanswered. Prints no
//       verdict, and takes every earlier verdict out of the record.
//   ask      <component>
//       Prints every unanswered row as a question, without Lean's verdict. Writes nothing.
//   add      <component> --row "<flags>; <calls> -> <answers>" --by <name>
//       Adds the person's own row. A flag is its field name or `not <field name>`; calls and
//       answers are the last parts of their constructors' names, separated by commas.
//   answer   <component> --row <k> --says allowed|forbidden --by <name> [--draft]
//       Records an answer. --draft marks an agent's answer in a draft or a rehearsal: it is never
//       shown as a person's, and the freeze refuses it unless asked to freeze a draft.
//   check    <component>
//       Once every row is answered: Lean decides each row in a scratch tree, the tool compares, the
//       clearing rule says which goals are clear. Ends in `ROWS clear: …` or `ROWS blocked (<n>)`.
//   resolve  <component> --row <k> --choice keep-lean|change-lean|change-sentence --by <name> [--draft]
//   resolve  <component> --goal <N> --choice without-rows --by <name> [--draft]
//   Every form takes [--components-dir <dir>]; generate, add and check take [--keep].
// Exit: 0 done, or every goal is clear; 1 refused or blocked, and every such line says who acts
//       next; 2 usage, no such component, or a file that could not be read or written.
//
// rows.json in the component folder is written by this tool and by the freeze, and by nothing else.
import { couldNotRun, locate, positiveNumber, splitArgs, type Outcome } from "../src/readback/args.ts";
import { defaultPaths } from "../src/gate/run-gate.ts";
import { addCommand, answerCommand, askCommand, checkCommand, generateCommand, resolveGoalCommand, resolveRowCommand, type RowsContext } from "../src/rows/commands.ts";
import { MAX_BOUND, ROW_CHOICES, SAYS, WITHOUT_ROWS } from "../src/rows/record.ts";

const TOOL = "rows";

export const USAGE = [
  "usage: rows.ts generate <component> [--bound <n>] [--per-goal <k>]",
  "       rows.ts ask      <component>",
  "       rows.ts add      <component> --row \"<flags>; <calls> -> <answers>\" --by <name>",
  "       rows.ts answer   <component> --row <k> --says allowed|forbidden --by <name> [--draft]",
  "       rows.ts check    <component>",
  "       rows.ts resolve  <component> --row <k> --choice keep-lean|change-lean|change-sentence --by <name> [--draft]",
  "       rows.ts resolve  <component> --goal <N> --choice without-rows --by <name> [--draft]",
  "       every form takes [--components-dir <dir>]; generate, add and check take [--keep]",
  "",
].join("\n");

const usage: Outcome = { code: 2, stdout: "", stderr: USAGE };

const OPTIONS: Readonly<Record<string, { readonly flags: readonly string[]; readonly options: readonly string[] }>> = {
  generate: { flags: ["--keep"], options: ["--bound", "--per-goal"] },
  ask: { flags: [], options: [] },
  add: { flags: ["--keep"], options: ["--row", "--by"] },
  answer: { flags: ["--draft"], options: ["--row", "--says", "--by"] },
  check: { flags: ["--keep"], options: [] },
  resolve: { flags: ["--draft"], options: ["--row", "--goal", "--choice", "--by"] },
};

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

export function run(argv: readonly string[]): Outcome {
  const subcommand = argv[0] ?? "";
  const shape = Object.hasOwn(OPTIONS, subcommand) ? OPTIONS[subcommand] : undefined;
  if (shape === undefined) return usage;
  const args = splitArgs(argv.slice(1), shape.flags, [...shape.options, "--components-dir"]);
  const component = args?.words[0];
  if (args === null || component === undefined || args.words.length !== 1) return usage;
  const componentsDir = args.options.get("--components-dir");
  const located = locate(TOOL, component, componentsDir);
  if (!located.ok) return located.outcome;
  const ctx: RowsContext = { dir: located.dir, component, paths: defaultPaths(componentsDir), keep: args.flags.has("--keep") };
  const option = (name: string): string | undefined => args.options.get(name);
  const by = option("--by");
  const draft = args.flags.has("--draft");

  switch (subcommand) {
    case "generate": {
      const boundText = option("--bound");
      const bound = boundText === undefined ? null : positiveNumber(boundText);
      const perGoal = positiveNumber(option("--per-goal") ?? "6");
      if ((boundText !== undefined && (bound === null || bound > MAX_BOUND)) || perGoal === null || perGoal < 2) return usage;
      return generateCommand(ctx, { bound, perGoal });
    }
    case "ask":
      return askCommand(ctx);
    case "add": {
      const row = option("--row");
      if (row === undefined || by === undefined) return usage;
      return addCommand(ctx, { row, by });
    }
    case "answer": {
      const row = positiveNumber(option("--row"));
      const says = oneOf(option("--says"), SAYS);
      if (row === null || says === null || by === undefined) return usage;
      return answerCommand(ctx, { row, says, by, draft });
    }
    case "check":
      return checkCommand(ctx);
    case "resolve": {
      const rowText = option("--row");
      const goalText = option("--goal");
      // One decision per call: a row or a goal, never both and never neither.
      if (by === undefined || (rowText === undefined) === (goalText === undefined)) return usage;
      if (goalText !== undefined) {
        const goal = positiveNumber(goalText);
        if (goal === null || option("--choice") !== WITHOUT_ROWS) return usage;
        return resolveGoalCommand(ctx, { goal, by, draft });
      }
      const row = positiveNumber(rowText);
      const choice = oneOf(option("--choice"), ROW_CHOICES);
      if (row === null || choice === null) return usage;
      return resolveRowCommand(ctx, { row, choice, by, draft });
    }
    default:
      return usage;
  }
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
