// `rows.ts check`, and the freeze's rows step: Lean decides every answered row, this file (a
// tool, never the session) compares each verdict with the answer, and the clearing rule
// (src/rows/coverage.ts) says which goals are clear.
//
// BLIND. Nothing is decided while a row is unanswered: then every unanswered row is a BLOCKED
// line and no Lean runs, so no verdict is printed or written before the last answer.
//
// THE FOURTH PART OF THE RULE. Besides the per-goal minimum of coverage.ts, every behaviour of one
// call that Lean decides must be answered, and agree: they hold the behaviour that does nothing,
// whatever answer "nothing" is, and a set of goals that only forbids lets it through.
//
// WHAT IT CLAIMS. An `ok row` line with a verdict is a theorem Lean compiled in a scratch tree;
// the gate proves it again from approval.json once the goals are frozen. `ROWS clear` is this
// tool's reading of those theorems and the answers, and is the freeze's to act on; it is never a
// verdict.
import { readManifest } from "../component/manifest.ts";
import { next, withNext, type Next } from "../readback/direction.ts";
import type { GatePaths } from "../gate/run-gate.ts";
import type { Manifest } from "../types.ts";
import { checkedGoals, flagNameProblems, specWorldFields } from "./check-text.ts";
import { clearing, rowProblemWords, sameCalls, type GoalClearing } from "./coverage.ts";
import { CHECK_MODULE, renderRowsModule, rowsAtLine, ROWS_MODULE } from "./lean.ts";
import { effectiveSays, frozenPart, readRows, rowedGoals, ROWS_FILE, type FrozenRows, type Hint, type Row, type RowsRecord, type WitnessRecord } from "./record.ts";
import { buildScratch, dropScratch, rebuildWith, runDriver, type Scratch } from "./scratch.ts";
import { forbiddenBy, parseTable, searchWitness, tableDriver, witnessGives, witnessTable, type Node, type Table } from "./table.ts";
import { flagWords, goalList, lastPart, rowWords } from "./vocab.ts";

export type TableRun = { readonly scratch: Scratch; readonly table: Table | null; readonly problem: string | null };

/** Builds Spec and Check in a scratch tree and has the driver print the table up to `bound` calls for the checks of `goals`. */
export function runTable(component: string, paths: GatePaths, goals: readonly number[], bound: number): TableRun {
  const scratch = buildScratch(component, paths, ["Spec", CHECK_MODULE]);
  if (!scratch.ok) return { scratch, table: null, problem: "the scratch build of Spec and Check failed" };
  if (!scratch.modules.includes(CHECK_MODULE)) return { scratch, table: null, problem: "the component has no Check.lean" };
  const run = runDriver(scratch, "RowsMain", tableDriver(goals), [String(bound)]);
  if (!run.ok) return { scratch, table: null, problem: `the driver failed: ${run.problem ?? ""}` };
  const table = parseTable(run.stdout, goals, bound);
  if (typeof table === "string") return { scratch, table: null, problem: table };
  return { scratch, table, problem: null };
}

/** The problems with the flag names a person reads in rows: each must be a field of Spec's World. */
export function flagProblems(dir: string, flagNames: readonly string[]): string[] {
  return flagNameProblems(flagNames, specWorldFields(dir));
}

type Found = { readonly witness: WitnessRecord; readonly root: Node };

/** The hint for one row, read off the table: forbidden by the first goal that some part of it breaks, else a witness. */
export function hintFor(table: Table, row: Row, found: Found[]): Hint {
  const hit = forbiddenBy(table, row.calls, row.answers)[0];
  if (hit !== undefined) {
    const world = table.worlds[hit.world];
    const nextCall = hit.next === undefined ? undefined : { call: hit.next.call, answers: [...table.responses], worlds: hit.next.worlds.map((w) => table.worlds[w]?.flags ?? []) };
    return { verdict: "forbidden", goal: hit.goal, prefix: hit.prefix, world: world?.flags ?? [], ...(nextCall === undefined ? {} : { next: nextCall }) };
  }
  // A witness found for an earlier row may give this one too.
  const known = found.find((entry) => witnessGives(entry.root, row.calls, row.answers));
  if (known !== undefined) return { verdict: "allowed", witness: known.witness.id };
  const root = searchWitness(table, row.calls, row.answers);
  if (root === null) return { verdict: "undecided" };
  const witness = witnessTable(root, found.length + 1, table.responses);
  found.push({ witness, root });
  return { verdict: "allowed", witness: witness.id };
}

export type RowsCheck = {
  readonly lines: readonly string[];
  readonly blocked: number;
  /** The record with Lean's hints and witnesses: only when every row was answered and Lean ran. */
  readonly record: RowsRecord | null;
};

/** Who gave an answer or a choice, as a line says it: the name, and whether it was an agent's draft. */
export function who(by: string, draft: boolean, what = "answer"): string {
  return `${by}${draft ? ` (an agent's draft ${what}, not a person's)` : ""}`;
}

function verdictWords(hint: Hint, bound: number, rowed: readonly number[]): string {
  if (hint.verdict === "forbidden") return `forbidden by goal ${hint.goal}`;
  if (hint.verdict === "allowed") return `allowed: an implementation that meets ${goalList(rowed)} on every history of at most ${bound} calls gives it (checked up to ${bound} calls)`;
  return "not decided";
}

/** How Lean came to forbid the row, when it is not plain from the row itself. */
function via(row: Row, hint: Hint): string {
  if (hint.verdict !== "forbidden") return "";
  const otherWorld = flagWords(hint.world) !== flagWords(row.world) ? `in the world "${flagWords(hint.world) || "no flag"}" ` : "";
  if (hint.next !== undefined) return ` (no part of it breaks a goal, but whatever an implementation that gives it answers to one more ${lastPart(hint.next.call)}, ${hint.next.answers.map(lastPart).join(" or ")}, goal ${hint.goal} is broken on that longer history)`;
  if (hint.prefix < row.calls.length) return ` (an implementation that gives this row first answers "${rowWords([], row.calls.slice(0, hint.prefix), row.answers.slice(0, hint.prefix))}", and ${otherWorld}goal ${hint.goal} forbids that)`;
  if (otherWorld !== "") return ` (an implementation sees only the calls, and ${otherWorld}goal ${hint.goal} forbids the same answers)`;
  return "";
}

function resolveLine(component: string, k: number): string {
  return `rows.ts resolve ${component} --row ${k} --choice <choice> --by <name>`;
}

/** Decides every answered row in Lean and compares. Writes nothing; the caller stores `record`. */
export function checkRows(dir: string, component: string, paths: GatePaths, keep = false): RowsCheck {
  const lines: string[] = [];
  let blocked = 0;
  const block = (fact: string, direction: Next): void => {
    blocked += 1;
    lines.push(`BLOCKED ${withNext(fact, direction)}`);
  };
  // The record comes back whenever Lean decided the rows, blocked or not: a choice the person makes next is about the verdict it holds.
  const done = (record: RowsRecord | null): RowsCheck => ({ lines: blocked > 0 ? [...lines, `ROWS blocked (${blocked})`] : lines, blocked, record });
  const manifest = readManifest(dir);
  if (!manifest.ok) {
    block(`rows factory.json cannot be used: ${manifest.problems[0] ?? ""}`, next("writer", "repairs factory.json (check-spec lists every problem)"));
    return done(null);
  }
  const read = readRows(dir, component);
  if (!read.ok) {
    block(`rows ${ROWS_FILE} cannot be used: ${read.problems[0] ?? ""}`, next("person", `decides whether ${ROWS_FILE} is restored from version control or deleted; after a deletion the rows are generated and answered again`));
    return done(null);
  }
  if (read.value === null) {
    block(`rows ${component} has no behaviour rows`, next("main session", `generates them (rows.ts generate ${component}), then asks the person each row blind`));
    return done(null);
  }
  const record = read.value;
  const open = record.rows.filter((row) => row.answer === null);
  if (open.length > 0) {
    // Blind: no Lean runs, and no verdict is shown, while a row waits for its answer.
    for (const row of open) block(`row ${row.id} is not answered, so no row is compared with Lean yet`, next("person", `answers it blind (rows.ts ask ${component}, then rows.ts answer ${component} --row ${row.id} --says allowed|forbidden --by <name>)`));
    return done(null);
  }
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  const rowed = rowedGoals(goalIds, record);
  const declared = checkedGoals(dir);
  const missing = rowed.filter((goal) => !declared.includes(goal));
  for (const goal of missing) {
    block(`rows goal ${goal} has no check in Check.lean (Check.ok${goal} and Check.goal${goal}), so no row can clear it`, next("person", `decides: approve goal ${goal} without rows (rows.ts resolve ${component} --goal ${goal} --choice without-rows --by <name>), or have the writer add its check to Check.lean`));
  }
  if (missing.length > 0) return done(null);
  if (rowed.length === 0) {
    for (const row of record.rows) lines.push(`ok row ${row.id} "${rowWords(row.world, row.calls, row.answers)}": not decided: every goal is approved without rows`);
    const result = settleGoals(manifest.value, frozenPart(record), lines, block, component);
    if (blocked === 0) lines.push(`ROWS clear: ${result}; no row is compared with Lean`);
    return done({ ...record, rows: record.rows.map((row) => ({ ...row, lean: { verdict: "undecided" } })), witnesses: [] });
  }
  const tableRun = runTable(component, paths, rowed, record.bound);
  try {
    // The scratch build's own lines only when one failed: the freeze prints its own scan line.
    lines.push(...tableRun.scratch.lines.filter((line) => !line.startsWith("ok ")));
    if (tableRun.table === null) {
      block(`rows Lean could not decide the rows: ${tableRun.problem ?? ""}`, next("writer", `makes Spec and Check compile and declare what rows need (make build COMPONENT=${component})`));
      return done(null);
    }
    const table = tableRun.table;
    const flagged = flagProblems(dir, [...new Set(table.worlds.flatMap((world) => world.flags.map(([name]) => name)))]);
    for (const problem of flagged) block(`rows ${problem}, so the words of a row may mislead the person`, next("writer", "names each flag of Check.World after a field of Spec's World"));
    if (flagged.length > 0) return done(null);
    const found: Found[] = [];
    const hinted = record.rows.map((row) => ({ row, prove: hintFor(table, row, found) }));
    const frozen: FrozenRows = { ...frozenPart(record), witnesses: found.map((entry) => entry.witness) };
    const rendered = renderRowsModule(manifest.value, frozen, hinted, rowed);
    const built = rebuildWith(tableRun.scratch, [{ module: ROWS_MODULE, text: rendered.text }]);
    const failed = new Set<number>();
    for (const message of built.messages) {
      if (message.severity === "error" && message.file.endsWith(`${ROWS_MODULE}.lean`)) for (const k of rowsAtLine(rendered, hinted, message.line)) failed.add(k);
    }
    if (!built.ok && failed.size === 0) {
      block(`rows Lean could not compile the rows: ${built.lines[built.lines.length - 1] ?? ""}`, next("main session", "reports a fault of the rows tool with this line"));
      return done(null);
    }
    const checked: Row[] = record.rows.map((row) => {
      const hint = hinted.find((entry) => entry.row.id === row.id)?.prove ?? { verdict: "undecided" as const };
      return { ...row, lean: failed.has(row.id) ? { verdict: "undecided" } : hint };
    });
    for (const { row, prove } of hinted) {
      const compared = compareRow(row, prove, failed.has(row.id), record.bound, rowed, component);
      if (compared === null) continue;
      lines.push(compared.line);
      if (compared.blocked) blocked += 1;
    }
    oneCallRule(table, checked, rowed, component, block);
    const result = settleGoals(manifest.value, { ...frozen, rows: checked }, lines, block, component);
    const finalRecord: RowsRecord = { ...record, rows: checked, witnesses: frozen.witnesses };
    if (blocked === 0) lines.push(`ROWS clear: ${result}, ${record.rows.length} rows answered, every one Lean decided agrees (allowed rows checked up to ${record.bound} calls)`);
    return done(finalRecord);
  } finally {
    dropScratch(tableRun.scratch, keep);
  }
}

export type Compared = { readonly line: string; readonly blocked: boolean };

/**
 * The line for one answered row: its words, who said what, Lean's verdict and how Lean came to it,
 * and, when the two disagree, the person's choice or who acts next. `failed`: the tool's verdict
 * did not compile in Lean. Null for a row without an answer (checkRows never gets that far).
 */
export function compareRow(row: Row, prove: Hint, failed: boolean, bound: number, rowed: readonly number[], component: string): Compared | null {
  const words = rowWords(row.world, row.calls, row.answers);
  const answer = row.answer;
  if (answer === null) return null;
  const said = who(answer.by, answer.draft);
  const blocked = (fact: string, direction: Next): Compared => ({ line: `BLOCKED ${withNext(fact, direction)}`, blocked: true });
  if (failed) return blocked(`row ${row.id} "${words}": the tool's verdict (${prove.verdict}) did not check in Lean`, next("main session", "reports a fault of the rows tool with this line"));
  if (prove.verdict === "undecided") {
    return { line: `ok row ${row.id} "${words}": not decided by Lean up to ${bound} calls (no part of it breaks a goal, and the tool found no implementation that gives it and meets every goal); ${said}'s answer, ${answer.says}, is kept and compared with nothing`, blocked: false };
  }
  const lean = `${verdictWords(prove, bound, rowed)}${via(row, prove)}`;
  const choice = row.resolution;
  if (answer.says === prove.verdict) return { line: `ok row ${row.id} "${words}": ${said} said ${answer.says}; Lean: ${lean}`, blocked: false };
  if (choice !== null && choice.choice === "keep-lean" && choice.leanSaid === prove.verdict) {
    return { line: `ok row ${row.id} "${words}": ${said} said ${answer.says}; Lean: ${lean}; ${who(choice.by, choice.draft, "choice")} kept the Lean after seeing it`, blocked: false };
  }
  if (choice === null || choice.leanSaid !== prove.verdict || choice.choice === "keep-lean") {
    return blocked(`row ${row.id} "${words}": asked blind, ${said} said ${answer.says}; Lean: ${lean}`, next("person", `picks keep-lean, change-lean or change-sentence for row ${row.id} (${resolveLine(component, row.id)})`));
  }
  const goalPart = prove.verdict === "forbidden" ? `goal ${prove.goal}` : goalList(rowed);
  const chose = `row ${row.id} "${words}": ${said} said ${answer.says}, Lean: ${lean}; ${who(choice.by, choice.draft, "choice")} chose ${choice.choice}`;
  if (choice.choice === "change-lean") return blocked(chose, next("writer", `changes the Lean of ${goalPart} in Spec.lean so that this row is ${answer.says}; then the read-back and the rows are checked again`));
  return blocked(chose, next("person", `rewrites ${goalPart} in goals.md; then the writer translates it again`));
}

/** Every behaviour of one call that Lean decides is answered, and agrees. */
function oneCallRule(table: Table, rows: readonly Row[], rowed: readonly number[], component: string, block: (fact: string, direction: Next) => void): void {
  const unasked: string[] = [];
  for (const c of table.calls) {
    for (const r of table.responses) {
      const decided = forbiddenBy(table, [c], [r]).length > 0 || searchWitness(table, [c], [r]) !== null;
      if (!decided) continue;
      const asked = rows.some((row) => row.lean !== null && row.lean.verdict !== "undecided" && effectiveSays(row) === row.lean.verdict && row.calls.length === 1 && lastPart(row.calls[0] ?? "") === lastPart(c) && lastPart(row.answers[0] ?? "") === lastPart(r));
      if (!asked) unasked.push(`${lastPart(c)} -> ${lastPart(r)}`);
    }
  }
  if (unasked.length > 0) block(`rows the behaviours of one call ${unasked.join("; ")} are not answered in agreement with Lean (${goalList(rowed)})`, next("main session", `generates rows again (rows.ts generate ${component}), then asks the person each new row blind`));
}

/** One line per goal of factory.json; the words for the ROWS line. */
function settleGoals(manifest: Manifest, rows: FrozenRows, lines: string[], block: (fact: string, direction: Next) => void, component: string): string {
  const result = clearing(rows, manifest.goals.map((goal) => goal.id));
  for (const goal of result.goals) goalLine(goal, rows, component, lines, block);
  for (const goal of result.strayGoals) block(`rows goal ${goal} is approved without rows and factory.json has no goal ${goal}`, next("person", `decides whether ${ROWS_FILE} is restored from version control or deleted`));
  // Row problems the comparison did not already block on.
  for (const problem of result.rowProblems.filter((entry) => entry.kind === "not-rowed" || entry.kind === "no-such-goal")) block(rowProblemWords(problem), next("main session", "reports a fault of the rows tool with this line"));
  const clear = result.goals.filter((goal) => goal.kind === "clear").length;
  const without = result.goals.filter((goal) => goal.kind === "without-rows").length;
  const total = manifest.goals.length;
  return `${clear} of ${total} goals clear through rows${without > 0 ? ` and ${without} approved without rows` : ""}`;
}

function goalLine(goal: GoalClearing, rows: FrozenRows, component: string, lines: string[], block: (fact: string, direction: Next) => void): void {
  if (goal.kind === "without-rows") {
    lines.push(`ok rows goal ${goal.goal}: approved without rows by ${who(goal.by, goal.draft, "choice")}; only its reading speaks for it, and the reading only blocks`);
    return;
  }
  if (goal.kind === "clear") {
    const [forbidden, allowed] = goal.pair;
    lines.push(`ok rows goal ${goal.goal}: ${goal.forbidden} forbidden by it, ${goal.allowed} allowed (up to ${rows.bound} calls); row ${forbidden.id} (forbidden) and row ${allowed.id} (allowed) differ in one ${sameCalls(forbidden, allowed) ? "answer" : "call"}, and the answers draw the line where Lean does`);
    return;
  }
  if (goal.kind === "no-forbidden") {
    block(`rows goal ${goal.goal} has no answered row that it forbids, in agreement with Lean`, next("main session", `generates rows again (rows.ts generate ${component}); if none can be found, the goal may be true of any code, and the person decides`));
    return;
  }
  block(`rows goal ${goal.goal} has ${goal.forbidden} forbidden ${goal.forbidden === 1 ? "row" : "rows"} and no allowed row one call or one answer away, in agreement with Lean`, next("main session", `generates rows again (rows.ts generate ${component}); if none is allowed, no implementation may meet every goal, and the person decides`));
}

