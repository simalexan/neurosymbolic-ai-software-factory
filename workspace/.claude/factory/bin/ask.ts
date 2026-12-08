// Asks one question of a component's model and prints the answer with its evidence in plain
// words: the number of reachable states and transitions for "no", the shortest order of events
// for "yes". The model's bounds are printed with every answer. Nothing is written.
// The answer is the search tool's claim; the evidence gate has Lean check it.
// Usage: node .claude/factory/bin/ask.ts <component> --question <id> [--without <switch>]
//          [--max-states <n>] [--components-dir <dir>]
// Exit:  0 an answer was printed ("no" or "yes"); 1 the tool has no answer it stands behind
//        (a broken model, the state limit, evidence that fails its own check);
//        2 usage, no such component, question or switch, or a component without a model.
import { claim, machinesOf, oneLine } from "../src/evidence/claim.ts";
import { openModel, parseMaxStates, type Outcome } from "../src/evidence/open-model.ts";
import { DEFAULT_MAX_STATES, explore } from "../src/evidence/search.ts";
import { askLines, machineLabel } from "../src/evidence/words.ts";

const USAGE = "usage: ask.ts <component> --question <id> [--without <switch>] [--max-states <n>] [--components-dir <dir>]\n";

type Request = { component: string; question: string; without: string | null; maxStates: number; componentsDir: string | undefined };

export function parseArgs(argv: readonly string[]): Request | null {
  let component: string | undefined;
  const options = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--question" || arg === "--without" || arg === "--max-states" || arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || options.has(arg)) return null;
      options.set(arg, value);
      i += 1;
    } else if (arg.startsWith("-") || component !== undefined) {
      return null;
    } else {
      component = arg;
    }
  }
  const question = options.get("--question");
  const limit = options.get("--max-states");
  const maxStates = limit === undefined ? DEFAULT_MAX_STATES : parseMaxStates(limit);
  if (component === undefined || question === undefined || maxStates === null) return null;
  return { component, question, without: options.get("--without") ?? null, maxStates, componentsDir: options.get("--components-dir") };
}

function known(ids: readonly string[]): string {
  return ids.length === 0 ? "none" : ids.join(", ");
}

export async function run(argv: readonly string[]): Promise<Outcome> {
  const request = parseArgs(argv);
  if (request === null) return { code: 2, stdout: "", stderr: USAGE };
  const opened = await openModel("ask", request.component, request.componentsDir);
  if (!opened.ok) return opened.outcome;
  const { modelFile, model } = opened.loaded;

  const question = modelFile.questions.find((entry) => entry.id === request.question);
  if (question === undefined) {
    return { code: 2, stdout: "", stderr: `ask: no question ${JSON.stringify(request.question)} in model.json; it lists: ${known(modelFile.questions.map((entry) => entry.id))}\n` };
  }
  const machine = machinesOf(modelFile).find((entry) => entry.without === request.without);
  if (machine === undefined) {
    return { code: 2, stdout: "", stderr: `ask: no switch ${JSON.stringify(request.without)} in model.json; it lists: ${known(modelFile.switches.map((entry) => entry.id))}\n` };
  }

  const refused = (problem: string): Outcome => ({ code: 1, stdout: `FAIL ${question.id} ${machineLabel(machine.without)}: ${problem}\n`, stderr: "" });
  let found;
  try {
    found = explore(model, machine.off, request.maxStates);
  } catch (error) {
    return refused(`tools/model.ts failed: ${oneLine(error)}`);
  }
  const result = claim(modelFile, model, machine, found, question.id);
  if (!result.ok) return refused(result.problem);
  return { code: 0, stdout: askLines(modelFile, machine, question, result.claim).map((line) => `${line}\n`).join(""), stderr: "" };
}

export async function main(argv: readonly string[]): Promise<number> {
  const outcome = await run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
