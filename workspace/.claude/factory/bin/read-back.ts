// Step 4 of the factory: read the Lean goals back, record how each reading compares with the
// person's sentence, record what the breaker found, and say what blocks approval.
//
// Usage: node .claude/factory/bin/read-back.ts <subcommand> <component> ...
//   bundle  <component>
//       Writes <transient>/readback/<component>/Spec.lean (Spec.lean with every comment removed)
//       and README.md there. Refuses when a sentence of goals.md or world.md, or one of the four
//       keywords, would still be in it.
//   save    <component> --answer <file>
//       Splits the reader's whole answer into <transient>/readings/<component>/goal-<N>.txt, one
//       file per goal of factory.json, and prints the record line for each. Records nothing.
//   record  <component> --goal <N> --reading <file> --comparison same|narrower|different|empty [--by <who>]
//       Stores the reader's reading of goal N and how it compares with the sentence of goals.md.
//       --by says who or what proposed the comparison (default: agent). `same` is refused for a
//       reading that says "not readable" or "Empty: suspected", or lists under Gaps: a name the
//       goal uses.
//   resolve <component> --goal <N> --choice keep-lean|change-lean|change-sentence --by <name>
//       Stores what the person picked for a reading that is not `same`.
//   resolve <component> --finding <K> --choice handled|accepted --by <name>
//       Stores that the person marked breaker finding K.
//   breaker <component> --finding <file> [--goal <N>]
//       Stores one finding of the breaker. It is open until the person marks it.
//   status  <component> [--readings]
//       Prints, goal by goal and finding by finding, what blocks approval. --readings also prints
//       each sentence beside its reading.
//   Every form takes [--components-dir <dir>].
// Exit: 0 done, or nothing blocks approval; 1 refused, or something blocks approval;
//       2 usage error, no such component, or a file that could not be read or written.
//
// readback.json in the component folder is written by this tool and by nothing else.
import { couldNotRun, locate, positiveNumber, splitArgs, type Outcome } from "../src/readback/args.ts";
import { breakerCommand, bundleCommand, recordCommand, resolveFindingCommand, resolveGoalCommand, saveCommand, statusCommand, type Context } from "../src/readback/commands.ts";
import { CHOICES, COMPARISONS, FINDING_MARKS } from "../src/readback/record-file.ts";

const TOOL = "read-back";

export const USAGE = [
  "usage: read-back.ts bundle  <component>",
  "       read-back.ts save    <component> --answer <file>",
  "       read-back.ts record  <component> --goal <N> --reading <file> --comparison same|narrower|different|empty [--by <who>]",
  "       read-back.ts resolve <component> --goal <N> --choice keep-lean|change-lean|change-sentence --by <name>",
  "       read-back.ts resolve <component> --finding <K> --choice handled|accepted --by <name>",
  "       read-back.ts breaker <component> --finding <file> [--goal <N>]",
  "       read-back.ts status  <component> [--readings]",
  "       every form takes [--components-dir <dir>]",
  "",
].join("\n");

const usage: Outcome = { code: 2, stdout: "", stderr: USAGE };

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

const OPTIONS: Readonly<Record<string, { readonly flags: readonly string[]; readonly options: readonly string[] }>> = {
  bundle: { flags: [], options: [] },
  save: { flags: [], options: ["--answer"] },
  record: { flags: [], options: ["--goal", "--reading", "--comparison", "--by"] },
  resolve: { flags: [], options: ["--goal", "--finding", "--choice", "--by"] },
  breaker: { flags: [], options: ["--finding", "--goal"] },
  status: { flags: ["--readings"], options: [] },
};

export function run(argv: readonly string[], env: Readonly<Record<string, string | undefined>> = process.env): Outcome {
  const subcommand = argv[0] ?? "";
  const shape = Object.hasOwn(OPTIONS, subcommand) ? OPTIONS[subcommand] : undefined;
  if (shape === undefined) return usage;
  const args = splitArgs(argv.slice(1), shape.flags, [...shape.options, "--components-dir"]);
  const component = args?.words[0];
  if (args === null || component === undefined || args.words.length !== 1) return usage;
  const located = locate(TOOL, component, args.options.get("--components-dir"));
  if (!located.ok) return located.outcome;
  const ctx: Context = { dir: located.dir, component, env };
  const option = (name: string): string | undefined => args.options.get(name);

  switch (subcommand) {
    case "bundle":
      return bundleCommand(ctx);
    case "save": {
      const answerPath = option("--answer");
      if (answerPath === undefined) return usage;
      return saveCommand(ctx, answerPath);
    }
    case "record": {
      const goal = positiveNumber(option("--goal"));
      const readingPath = option("--reading");
      const comparison = oneOf(option("--comparison"), COMPARISONS);
      if (goal === null || readingPath === undefined || comparison === null) return usage;
      return recordCommand(ctx, { goal, readingPath, comparison, by: option("--by") ?? "agent" });
    }
    case "resolve": {
      const by = option("--by");
      const goalText = option("--goal");
      const findingText = option("--finding");
      // One decision per call: a goal or a finding, never both and never neither.
      if (by === undefined || (goalText === undefined) === (findingText === undefined)) return usage;
      if (goalText !== undefined) {
        const goal = positiveNumber(goalText);
        const choice = oneOf(option("--choice"), CHOICES);
        if (goal === null || choice === null) return usage;
        return resolveGoalCommand(ctx, { goal, choice, by });
      }
      const id = positiveNumber(findingText);
      const mark = oneOf(option("--choice"), FINDING_MARKS);
      if (id === null || mark === null) return usage;
      return resolveFindingCommand(ctx, { id, mark, by });
    }
    case "breaker": {
      const findingPath = option("--finding");
      const goalText = option("--goal");
      const goal = goalText === undefined ? null : positiveNumber(goalText);
      if (findingPath === undefined || (goalText !== undefined && goal === null)) return usage;
      return breakerCommand(ctx, { findingPath, goal });
    }
    case "status":
      return statusCommand(ctx, args.flags.has("--readings"));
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
  process.exitCode = await main(process.argv.slice(2));
}
