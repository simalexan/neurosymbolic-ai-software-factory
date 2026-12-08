// The six subcommands of bin/rows.ts, each as a function from a located component to what is
// printed and the exit code. Exit 0: done, or every goal is clear. Exit 1: refused, or something
// blocks; every such line ends with who acts next. Exit 2: the command could not run.
//
// Who runs which. `generate`, `ask` and `check` are the main session's; `answer`, `add` and
// `resolve` record the person's own word, and the guard asks the person before each and refuses
// them to every factory agent (GUARD.md).
//
// BLIND. `generate` and `add` write no verdict and take every earlier one out of the record;
// `ask` prints the question and nothing else; `check` decides nothing until every row is
// answered. Nothing any of them writes or prints says why a row was asked.
import { printed, couldNotRun, type Outcome } from "../readback/args.ts";
import { next, withNext, type Next } from "../readback/direction.ts";
import { hasFreezeRecords } from "../readback/freeze.ts";
import { LOCK_MESSAGE, withLock } from "../readback/lock.ts";
import { nameProblem } from "../readback/text.ts";
import { readManifest } from "../component/manifest.ts";
import type { GatePaths } from "../gate/run-gate.ts";
import { checkedGoals } from "./check-text.ts";
import { checkRows, flagProblems, runTable, who } from "./check.ts";
import { blindOrder, generate } from "./generate.ts";
import { dropScratch } from "./scratch.ts";
import {
  DEFAULT_BOUND, emptyRows, readRows, rowedGoals, ROWS_FILE, withoutVerdicts, writeRows, type Flags, type Row, type RowChoice, type RowsRecord, type Says,
} from "./record.ts";
import { lastPart, rowWords, type FlagValue } from "./vocab.ts";

const TOOL = "rows";

export type RowsContext = {
  readonly dir: string;
  readonly component: string;
  readonly paths: GatePaths;
  /** Keep the scratch tree of a Lean run for inspection. */
  readonly keep: boolean;
  /** How long a writing command waits for another one to finish. Left out everywhere but in tests. */
  readonly lockWaitMs?: number;
};

function refusal(command: string, fact: string, direction: Next): Outcome {
  return printed(1, [`REFUSED ${withNext(`${command} ${fact}`, direction)}`]);
}

function frozenRefusal(command: string, ctx: RowsContext): Outcome {
  return refusal(command, `the goals of ${ctx.component} are frozen, and so are the rows they were approved with`, next("person", `thaws the component first if a goal is to change: node .claude/factory/bin/freeze.ts ${ctx.component} --thaw --approved-by <name>`));
}

const REPAIR_MANIFEST = next("writer", "repairs factory.json (check-spec lists every problem)");

function recordRefusal(command: string, problems: readonly string[]): Outcome {
  return refusal(command, `${ROWS_FILE} cannot be used: ${problems[0] ?? ""}`, next("person", `decides whether ${ROWS_FILE} is restored from version control or deleted; after a deletion the rows are generated and answered again`));
}

/** Runs a command that reads, changes and writes the record, with no other record command in between. */
function alone(ctx: RowsContext, command: () => Outcome): Outcome {
  const locked = withLock(ctx.dir, command, ctx.lockWaitMs);
  return locked.held ? locked.value : couldNotRun(TOOL, LOCK_MESSAGE);
}

function saved(ctx: RowsContext, record: RowsRecord, lines: readonly string[], code: 0 | 1 = 0): Outcome {
  const problem = writeRows(ctx.dir, record);
  return problem === null ? printed(code, lines) : couldNotRun(TOOL, problem);
}

function typeOf(constructor: string): string {
  return constructor.slice(0, constructor.lastIndexOf("."));
}

function unansweredCount(record: RowsRecord): number {
  return record.rows.filter((row) => row.answer === null).length;
}

export type GenerateRequest = { readonly bound: number | null; readonly perGoal: number };

/** `generate`: adds the rows to ask, unanswered, and takes every verdict out of the record. Prints no verdict. */
export function generateCommand(ctx: RowsContext, request: GenerateRequest): Outcome {
  return alone(ctx, () => generateRows(ctx, request));
}

function generateRows(ctx: RowsContext, request: GenerateRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("generate", ctx);
  const manifest = readManifest(ctx.dir);
  if (!manifest.ok) return refusal("generate", manifest.problems[0] ?? "", REPAIR_MANIFEST);
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("generate", read.problems);
  const bound = request.bound ?? read.value?.bound ?? DEFAULT_BOUND;
  const tooLong = read.value?.rows.find((row) => row.calls.length > bound);
  if (tooLong !== undefined) return refusal("generate", `row ${tooLong.id} has ${tooLong.calls.length} calls, more than the bound ${bound} asked for`, next("main session", `generates with a bound of at least ${tooLong.calls.length}`));
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  const declared = checkedGoals(ctx.dir);
  const wanted = read.value === null ? goalIds : rowedGoals(goalIds, read.value);
  const goals = wanted.filter((goal) => declared.includes(goal));
  const notes = wanted
    .filter((goal) => !declared.includes(goal))
    .map((goal) => `note goal ${goal} has no check in Check.lean (Check.ok${goal}), so no row is generated for it; it is settled only by the person's choice without-rows (rows.ts resolve ${ctx.component} --goal ${goal} --choice without-rows --by <name>) or by a check the writer adds`);
  if (goals.length === 0) return printed(1, [...notes, `REFUSED ${withNext(`generate no goal of ${ctx.component} has a check in Check.lean`, next("writer", "writes Check.lean: Check.World, Check.allowed, and Check.ok<N> with its theorem Check.goal<N> for each goal that fits the row form (factory-writing says how)"))}`]);

  const started = runTable(ctx.component, ctx.paths, goals, bound);
  try {
    const lines = [...started.scratch.lines];
    if (started.table === null) {
      return printed(1, [...lines, `REFUSED ${withNext(`generate Lean could not list the histories: ${started.problem ?? ""}`, next("writer", `makes Check.lean declare World, allowed, ok<N> and goal<N> for each goal with a check, allCalls, allResponses, allResponses_complete, worlds, worlds_complete and machine (make build COMPONENT=${ctx.component})`))}`]);
    }
    const table = started.table;
    const flagged = flagProblems(ctx.dir, [...new Set(table.worlds.flatMap((world) => world.flags.map(([name]) => name)))]);
    if (flagged.length > 0) return printed(1, [...lines, ...flagged.map((problem) => `REFUSED ${withNext(`generate ${problem}, so the words of a row may mislead the person`, next("writer", "names each flag of Check.World after a field of Spec's World"))}`)]);
    const callType = typeOf(table.calls[0] ?? "");
    const responseType = typeOf(table.responses[0] ?? "");
    const known = read.value;
    // While no row exists the record takes the types Check lists; after that they are the rows' own.
    const base = known === null || known.rows.length === 0 ? { ...(known ?? emptyRows(ctx.component, bound, callType, responseType)), callType, responseType } : known;
    if (base.callType !== callType || base.responseType !== responseType) {
      return printed(1, [...lines, `REFUSED ${withNext(`generate ${ROWS_FILE} holds rows of ${base.callType} and ${base.responseType}, and Check.lean now lists ${callType} and ${responseType}`, next("person", `decides whether ${ROWS_FILE} is deleted, so that the rows are generated and answered again`))}`]);
    }
    const existing = base.rows.map((row) => ({ worldIndex: table.worlds.findIndex((w) => JSON.stringify(w.flags) === JSON.stringify(row.world) && w.calls.join(",") === row.calls.join(",")), calls: row.calls, answers: row.answers }));
    const generation = generate(table, request.perGoal, 3, existing);
    const fresh = generation.rows.flatMap((candidate) => {
      const world = table.worlds[candidate.worldIndex];
      return world === undefined ? [] : [{ world: world.flags, calls: candidate.calls, answers: candidate.answers }];
    });
    const ordered = blindOrder(ctx.component, fresh, (row) => rowWords(row.world, row.calls, row.answers));
    const rows: Row[] = [...base.rows];
    for (const row of ordered) rows.push({ id: rows.length + 1, origin: "generated", world: row.world, calls: row.calls, answers: row.answers, answer: null, resolution: null, lean: null });
    const record = withoutVerdicts({ ...base, bound, rows });
    const open = unansweredCount(record);
    return saved(ctx, record, [
      ...lines,
      ...notes,
      withNext(`ROWS generated for ${ctx.component}: ${ordered.length} new ${ordered.length === 1 ? "row" : "rows"} from every history of at most ${bound} calls (${table.worlds.length} worlds); ${open} of ${rows.length} rows unanswered`, open > 0 ? next("main session", `asks the person each row blind (rows.ts ask ${ctx.component}), and shows no verdict before every row is answered`) : next("main session", `runs rows.ts check ${ctx.component}`)),
    ]);
  } finally {
    dropScratch(started.scratch, ctx.keep);
  }
}

export const ASK_HEADER = "Each row is a world (its flags), the calls that arrive in order, and the answers the component gives, one per call. Answer each blind: should this happen? Lean's verdict is shown only after every row is answered.";

/** The question for one row: its words and nothing else. */
export function askLine(row: Row): string {
  return `ask row ${row.id}: ${rowWords(row.world, row.calls, row.answers)}. Should this happen? (allowed or forbidden)`;
}

/** `ask`: every unanswered row as a question, without a verdict, by number. Writes nothing. */
export function askCommand(ctx: RowsContext): Outcome {
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("ask", read.problems);
  if (read.value === null) return refusal("ask", `${ctx.component} has no behaviour rows`, next("main session", `generates them (rows.ts generate ${ctx.component})`));
  const open = read.value.rows.filter((row) => row.answer === null);
  if (open.length === 0) return printed(0, [withNext(`ASK nothing: every row of ${ctx.component} is answered`, next("main session", `runs rows.ts check ${ctx.component}`))]);
  return printed(0, [ASK_HEADER, ...open.map(askLine), withNext(`ASK ${open.length} ${open.length === 1 ? "row" : "rows"}`, next("person", `answers each, blind (rows.ts answer ${ctx.component} --row <k> --says allowed|forbidden --by <name>)`))]);
}

export type AddRequest = { readonly row: string; readonly by: string };

/** `add`: the person's own row, unanswered. */
export function addCommand(ctx: RowsContext, request: AddRequest): Outcome {
  return alone(ctx, () => addRow(ctx, request));
}

function words(part: string): string[] {
  return part.split(",").map((word) => word.trim()).filter((word) => word !== "" && word !== "(no call)" && word !== "(no answer)");
}

function addRow(ctx: RowsContext, request: AddRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("add", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("add", read.problems);
  if (read.value === null) return refusal("add", `${ctx.component} has no rows to add to yet`, next("main session", `generates them first (rows.ts generate ${ctx.component})`));
  const record = read.value;
  const again = next("person", "writes the row again");
  const text = request.row;
  const semicolon = text.indexOf(";");
  const flagPart = semicolon < 0 ? "" : text.slice(0, semicolon);
  const parts = (semicolon < 0 ? text : text.slice(semicolon + 1)).split("->");
  if (parts.length !== 2) return refusal("add", 'the row must read "<flags>; <calls> -> <answers>"', again);
  // The words a row may use come from the compiled Check: its calls, its answers and the flags of its World.
  const vocabulary = runTable(ctx.component, ctx.paths, [], 0);
  try {
    if (vocabulary.table === null) return printed(1, [...vocabulary.scratch.lines, `REFUSED ${withNext(`add Lean could not list the calls and answers: ${vocabulary.problem ?? ""}`, next("writer", `makes Spec and Check compile (make build COMPONENT=${ctx.component})`))}`]);
    const table = vocabulary.table;
    const calls = words(parts[0] ?? "").map((word) => table.calls.find((c) => lastPart(c) === word) ?? `?${word}`);
    const answers = words(parts[1] ?? "").map((word) => table.responses.find((r) => lastPart(r) === word) ?? `?${word}`);
    const unknown = [...calls, ...answers].filter((word) => word.startsWith("?"));
    if (unknown.length > 0) return refusal("add", `the words ${unknown.map((word) => word.slice(1)).join(", ")} are not calls or answers of ${ctx.component} (calls: ${table.calls.map(lastPart).join(", ")}; answers: ${table.responses.map(lastPart).join(", ")})`, again);
    if (calls.length !== answers.length) return refusal("add", `the row has ${calls.length} calls and ${answers.length} answers: one answer per call`, again);
    if (calls.length > record.bound) return refusal("add", `the row has ${calls.length} calls, more than the bound ${record.bound}`, again);
    const given = words(flagPart);
    const kinds = table.worlds[0]?.flags ?? [];
    const world: [string, FlagValue][] = [];
    for (const [name, value] of kinds) {
      if (typeof value !== "boolean") return refusal("add", `the flag ${name} is not yes or no, which an added row cannot say yet`, next("person", "answers the generated rows instead"));
      if (given.includes(name)) world.push([name, true]);
      else if (given.includes(`not ${name}`)) world.push([name, false]);
      else return refusal("add", `the row does not say ${name} or not ${name}`, again);
    }
    const extra = given.filter((word) => !kinds.some(([name]) => word === name || word === `not ${name}`));
    if (extra.length > 0) return refusal("add", `the words ${extra.join(", ")} are not flags of ${ctx.component} (flags: ${kinds.map(([name]) => name).join(", ") || "none"})`, again);
    const flags: Flags = world;
    if (record.rows.some((row) => rowWords(row.world, row.calls, row.answers) === rowWords(flags, calls, answers))) return refusal("add", `the row "${rowWords(flags, calls, answers)}" is there already`, next("person", "answers it as it is"));
    const id = record.rows.length + 1;
    const row: Row = { id, origin: "person", world: flags, calls, answers, answer: null, resolution: null, lean: null };
    return saved(ctx, withoutVerdicts({ ...record, rows: [...record.rows, row] }), [withNext(`ok add row ${id}: ${rowWords(flags, calls, answers)} (added by ${request.by})`, next("person", `answers it (rows.ts answer ${ctx.component} --row ${id} --says allowed|forbidden --by <name>)`))]);
  } finally {
    dropScratch(vocabulary.scratch, ctx.keep);
  }
}

export type AnswerRequest = { readonly row: number; readonly says: Says; readonly by: string; readonly draft: boolean };

/** `answer`: the person's answer to one row, given blind. */
export function answerCommand(ctx: RowsContext, request: AnswerRequest): Outcome {
  return alone(ctx, () => answerRow(ctx, request));
}

function answerRow(ctx: RowsContext, request: AnswerRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("answer", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("answer", read.problems);
  const record = read.value;
  const row = record?.rows.find((entry) => entry.id === request.row);
  if (record === null || row === undefined) return refusal("answer", `${ctx.component} has no row ${request.row}`, next("main session", `asks again (rows.ts ask ${ctx.component})`));
  if (row.answer !== null) return refusal("answer", `row ${row.id} was answered already, by ${who(row.answer.by, row.answer.draft)}`, next("person", `keeps that answer; once rows.ts check shows Lean's verdict, a disagreement is settled with rows.ts resolve ${ctx.component} --row ${row.id}`));
  const answered: RowsRecord = { ...record, rows: record.rows.map((entry) => (entry.id === row.id ? { ...entry, answer: { says: request.says, by: request.by, draft: request.draft } } : entry)) };
  const open = unansweredCount(answered);
  const done = `ok answer row ${row.id}: ${request.says}, answered by ${who(request.by, request.draft)}`;
  return saved(ctx, answered, [open > 0 ? `${done}; ${open} ${open === 1 ? "row" : "rows"} still unanswered` : withNext(`${done}; every row is answered`, next("main session", `runs rows.ts check ${ctx.component}`))]);
}

/** `check`: Lean decides every answered row, the tool compares, the clearing rule settles each goal. */
export function checkCommand(ctx: RowsContext): Outcome {
  return alone(ctx, () => {
    const result = checkRows(ctx.dir, ctx.component, ctx.paths, ctx.keep);
    if (result.record !== null && !hasFreezeRecords(ctx.dir)) {
      const problem = writeRows(ctx.dir, result.record);
      if (problem !== null) return couldNotRun(TOOL, problem);
    }
    return printed(result.blocked === 0 ? 0 : 1, result.lines);
  });
}

export type ResolveRowRequest = { readonly row: number; readonly choice: RowChoice; readonly by: string; readonly draft: boolean };

/** `resolve --row`: the person's choice about a row whose answer Lean disagrees with. */
export function resolveRowCommand(ctx: RowsContext, request: ResolveRowRequest): Outcome {
  return alone(ctx, () => resolveRow(ctx, request));
}

function resolveRow(ctx: RowsContext, request: ResolveRowRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("resolve", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("resolve", read.problems);
  const record = read.value;
  const row = record?.rows.find((entry) => entry.id === request.row);
  if (record === null || row === undefined) return refusal("resolve", `${ctx.component} has no row ${request.row}`, next("main session", `runs rows.ts check ${ctx.component} and relays its lines`));
  if (row.answer === null || row.lean === null) return refusal("resolve", `row ${row.id} has no answer compared with Lean yet`, next("main session", `runs rows.ts check ${ctx.component} once every row is answered`));
  if (row.lean.verdict === "undecided" || row.lean.verdict === row.answer.says) return refusal("resolve", `row ${row.id}: the answer and Lean's last verdict agree, or Lean did not decide it, so there is nothing to choose`, next("main session", `runs rows.ts check ${ctx.component}`));
  const leanSaid = row.lean.verdict;
  const chosen: RowsRecord = { ...record, rows: record.rows.map((entry) => (entry.id === row.id ? { ...entry, resolution: { choice: request.choice, leanSaid, by: request.by, draft: request.draft } } : entry)) };
  const meaning = request.choice === "keep-lean" ? `the row now counts as ${leanSaid}, Lean's verdict` : request.choice === "change-lean" ? "the Lean goal goes back to the writer" : "the sentence goes back to the person";
  return saved(ctx, chosen, [withNext(`ok resolve row ${row.id}: ${who(request.by, request.draft, "choice")} chose ${request.choice} about Lean's verdict ${leanSaid}; ${meaning}`, next("main session", `runs rows.ts check ${ctx.component}`))]);
}

export type ResolveGoalRequest = { readonly goal: number; readonly by: string; readonly draft: boolean };

/**
 * `resolve --goal N --choice without-rows`: the person approves a goal that does not fit the row
 * form without rows. Refused for a goal Check.lean has a check for: rows can clear that one.
 */
export function resolveGoalCommand(ctx: RowsContext, request: ResolveGoalRequest): Outcome {
  return alone(ctx, () => resolveGoal(ctx, request));
}

function resolveGoal(ctx: RowsContext, request: ResolveGoalRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("resolve", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const manifest = readManifest(ctx.dir);
  if (!manifest.ok) return refusal("resolve", manifest.problems[0] ?? "", REPAIR_MANIFEST);
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  if (!goalIds.includes(request.goal)) return refusal("resolve", `factory.json lists no goal ${request.goal}`, next("main session", "names a goal factory.json lists"));
  if (checkedGoals(ctx.dir).includes(request.goal)) return refusal("resolve", `goal ${request.goal} has a check in Check.lean (Check.ok${request.goal}), so rows can clear it`, next("main session", `generates rows for it (rows.ts generate ${ctx.component}) and asks the person each one blind`));
  const read = readRows(ctx.dir, ctx.component);
  if (!read.ok) return recordRefusal("resolve", read.problems);
  // A component none of whose goals fits the row form has no rows at all. The two type names are
  // then placeholders: no row speaks of them, and `generate` takes the real ones while no row exists.
  const space = manifest.value.implementationType.slice(0, Math.max(0, manifest.value.implementationType.lastIndexOf(".")));
  const prefix = space === "" ? "" : `${space}.`;
  const record = read.value ?? emptyRows(ctx.component, DEFAULT_BOUND, `${prefix}Call`, `${prefix}Response`);
  const unrowed = [...record.unrowed.filter((entry) => entry.goal !== request.goal), { goal: request.goal, by: request.by, draft: request.draft }].sort((a, b) => a.goal - b.goal);
  return saved(ctx, withoutVerdicts({ ...record, unrowed }), [withNext(`ok resolve goal ${request.goal}: approved without rows by ${who(request.by, request.draft, "choice")}; the record, the gate's rows line and the report say so`, next("main session", `runs rows.ts check ${ctx.component} once every row is answered`))]);
}
