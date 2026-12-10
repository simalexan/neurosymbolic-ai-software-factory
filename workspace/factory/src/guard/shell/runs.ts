// Recognises, in the programs a command starts, the steps that belong to the person: the freeze,
// the recording of a read-back, and among those the resolution, which is the person's own choice;
// the answers, rows and choices of the behaviour rows; and the one tool that runs production's
// code, the harness of the observed step.
import type { Word } from "./lex.ts";
import type { SimpleCommand } from "./read-command.ts";

const MAKE = new Set(["make", "gmake"]);
/** Programs that run a TypeScript file or a line of JavaScript. */
const RUNNERS = new Set(["node", "nodejs", "tsx", "ts-node", "bun", "deno", "npx"]);
const PACKAGE_RUNNERS = new Set(["npm", "pnpm", "yarn"]);
/** `…/freeze.ts`, and not `kit-freeze.ts` or `freeze.test.ts`. */
const FREEZE_BIN = /(?<![A-Za-z0-9_-])freeze\.ts(?![A-Za-z0-9_-])/;
const KIT_FREEZE_BIN = /(?<![A-Za-z0-9_])kit-freeze\.ts(?![A-Za-z0-9_-])/;
const READ_BACK_BIN = "read-back.ts";
// `save` records nothing, but it writes the reading files that `record` reads: the main session's step.
const READ_BACK_WRITES = new Set(["record", "resolve", "breaker", "save"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

/** The goals of a `make` call: its words that are neither options nor `NAME=value`. */
export function makeGoals(command: SimpleCommand): string[] {
  if (!MAKE.has(command.name)) return [];
  return command.args.map((word) => word.text).filter((text) => text !== "" && !text.startsWith("-") && !ASSIGNMENT.test(text));
}

export type FreezeKind = "freeze" | "kit-freeze";

/**
 * Which freeze the command runs, if any: `make freeze` or freeze.ts, `make kit-freeze` or
 * kit-freeze.ts, started directly or through node (also inside a line given to `node -e`).
 * `kit-freeze.ts --check` writes nothing and is not one.
 */
export function freezeRun(commands: readonly SimpleCommand[]): FreezeKind | null {
  let found: FreezeKind | null = null;
  for (const command of commands) {
    const goals = [...makeGoals(command), ...(PACKAGE_RUNNERS.has(command.name) ? command.args.map((word) => word.text) : [])];
    if (goals.includes("freeze")) return "freeze";
    if (goals.includes("kit-freeze")) found = "kit-freeze";
    const started = [command.name, ...(RUNNERS.has(command.name) ? command.args.map((word) => word.text) : [])];
    if (started.some((text) => FREEZE_BIN.test(text))) return "freeze";
    if (started.some((text) => KIT_FREEZE_BIN.test(text)) && !command.args.some((word) => word.text === "--check")) found = "kit-freeze";
  }
  return found;
}

const COMPONENTS_DIR = "--components-dir";

/**
 * The folders the freeze.ts calls of the command are pointed at with `--components-dir`, when
 * every freeze in the command is such a call. null when some freeze works on the workspace's own
 * components: `make freeze`, or freeze.ts without the option.
 *
 * freeze.ts takes the option as two words, once, and refuses what it does not know; so a call
 * that carries it either works in that folder or does nothing.
 */
export function freezeFolders(commands: readonly SimpleCommand[]): Word[] | null {
  const folders: Word[] = [];
  for (const command of commands) {
    if (makeGoals(command).includes("freeze") || (PACKAGE_RUNNERS.has(command.name) && command.args.some((word) => word.text === "freeze"))) return null;
    const started = [command.name, ...(RUNNERS.has(command.name) ? command.args.map((word) => word.text) : [])];
    if (!started.some((text) => FREEZE_BIN.test(text))) continue;
    const given = command.args.flatMap((word, index) => (word.text === COMPONENTS_DIR ? [command.args[index + 1]] : []));
    if (given.length === 0) return null;
    for (const folder of given) {
      if (folder === undefined) return null;
      folders.push(folder);
    }
  }
  return folders;
}

/** True when this one program is read-back.ts, started directly or through node, with the given subcommand among its words. */
function runsReadBack(command: SimpleCommand, subcommands: ReadonlySet<string>): boolean {
  const words = command.args.map((word) => word.text);
  const direct = command.name === READ_BACK_BIN;
  const through = RUNNERS.has(command.name) && words.some((text) => text.includes(READ_BACK_BIN));
  return (direct || through) && words.some((text) => subcommands.has(text));
}

const RESOLVE = new Set(["resolve"]);

/** True when the command records a resolution: the person's choice about a reading or a finding. */
export function resolvesReadBack(commands: readonly SimpleCommand[]): boolean {
  return commands.some((command) => runsReadBack(command, RESOLVE));
}

/**
 * The folders the `read-back.ts resolve` calls of the command are pointed at with
 * `--components-dir`, when every such call carries the option. null when some call works on the
 * workspace's own components. read-back.ts takes the option as two words, once, and refuses what
 * it does not know.
 */
export function resolveFolders(commands: readonly SimpleCommand[]): Word[] | null {
  const folders: Word[] = [];
  for (const command of commands) {
    if (!runsReadBack(command, RESOLVE)) continue;
    const given = command.args.flatMap((word, index) => (word.text === COMPONENTS_DIR ? [command.args[index + 1]] : []));
    if (given.length === 0) return null;
    for (const folder of given) {
      if (folder === undefined) return null;
      folders.push(folder);
    }
  }
  return folders;
}

/** True when the command records a reading, a resolution or a breaker finding in readback.json. */
export function recordsReadBack(commands: readonly SimpleCommand[]): boolean {
  return commands.some((command) => runsReadBack(command, READ_BACK_WRITES));
}

/** The rows subcommands that record the person's own word: an answer, a row of their own, a choice. */
export const ROWS_PERSON = new Set(["answer", "add", "resolve"]);
/** The rows subcommands the main session runs: they write no answer and print no verdict before every row is answered. */
export const ROWS_SESSION = new Set(["generate", "ask", "check"]);

/** True when this one program is rows.ts, started directly or through node, with one of the given subcommands among its words (any subcommand when `subcommands` is null). */
function runsRowsTool(command: SimpleCommand, subcommands: ReadonlySet<string> | null): boolean {
  const words = command.args.map((word) => word.text);
  const direct = /(?:^|\/)rows\.ts$/.test(command.name);
  const through = RUNNERS.has(command.name) && words.some((text) => /(?:^|\/)rows\.ts$/.test(text));
  return (direct || through) && (subcommands === null || words.some((text) => subcommands.has(text)));
}

/** True when the command runs rows.ts at all. */
export function runsRows(commands: readonly SimpleCommand[]): boolean {
  return commands.some((command) => runsRowsTool(command, null));
}

/** True when the command records the person's word with rows.ts: an answer, a row of their own or a choice. */
export function recordsRowAnswer(commands: readonly SimpleCommand[]): boolean {
  return commands.some((command) => runsRowsTool(command, ROWS_PERSON));
}

/**
 * The folders the person's rows.ts calls of the command are pointed at with `--components-dir`,
 * when every such call carries the option; null when some call works on the workspace's own
 * components. rows.ts takes the option as two words, once, and refuses what it does not know.
 */
export function rowsAnswerFolders(commands: readonly SimpleCommand[]): Word[] | null {
  const folders: Word[] = [];
  for (const command of commands) {
    if (!runsRowsTool(command, ROWS_PERSON)) continue;
    const given = command.args.flatMap((word, index) => (word.text === COMPONENTS_DIR ? [command.args[index + 1]] : []));
    if (given.length === 0) return null;
    for (const folder of given) {
      if (folder === undefined) return null;
      folders.push(folder);
    }
  }
  return folders;
}

/** In a command the guard cannot read, the tool's name is enough to refuse an agent, and the tool with a subcommand of the person's to ask. */
export const MENTIONS_ROWS = /(?<![A-Za-z0-9_-])rows\.ts(?![A-Za-z0-9_-])/;
export const MENTIONS_ROWS_ANSWER = /rows\.ts[\s\S]*(?<![A-Za-z0-9_-])(?:answer|add|resolve)(?![A-Za-z0-9_-])/;

/** `…/observe.ts`, the production harness. */
const OBSERVE_BIN = /(?<![A-Za-z0-9_-])observe\.ts(?![A-Za-z0-9_-])/;
const OBSERVED_RERUN = "observed-rerun";

/**
 * True when the command runs the production harness: observe.ts, started directly or through node
 * (also inside a line given to `node -e`), or `make observed-rerun`. Either runs a component's
 * adapter and with it production's own code.
 */
export function runsProduction(commands: readonly SimpleCommand[]): boolean {
  for (const command of commands) {
    const goals = [...makeGoals(command), ...(PACKAGE_RUNNERS.has(command.name) ? command.args.map((word) => word.text) : [])];
    if (goals.includes(OBSERVED_RERUN)) return true;
    const started = [command.name, ...(RUNNERS.has(command.name) ? command.args.map((word) => word.text) : [])];
    if (started.some((text) => OBSERVE_BIN.test(text))) return true;
  }
  return false;
}

/** In a command the guard cannot read, either name is enough to refuse an agent and to ask the person. */
export const MENTIONS_PRODUCTION = /(?<![A-Za-z0-9_-])(?:observe\.ts|observed-rerun)(?![A-Za-z0-9_-])/;
