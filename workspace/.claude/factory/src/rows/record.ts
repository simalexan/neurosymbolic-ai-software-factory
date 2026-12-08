// rows.json: the behaviour rows of a component, the answer to each, who gave it, and, once
// `rows.ts check` ran with every row answered, the hint Lean's proof of the row's verdict is
// built from. Written only by bin/rows.ts (and by the freeze, from the same check); copied into
// approval.json by the freeze. Sealed like readback.json: sorted keys, a checksum of the rest,
// byte for byte what the tool writes.
//
// BLINDNESS, BY CONSTRUCTION. The record holds nothing from which a verdict can be read while any
// row is unanswered: no hint and no witness (a witness gives the answers of an implementation that
// meets every goal, so every row it gives is allowed). `generate` and `add` clear both, `check`
// writes them only when every row is answered, and the strict reader below refuses a record that
// breaks the rule. Why a row was picked is never written anywhere: it is a verdict in other words.
// Generated rows are numbered in an order that does not follow the order they were picked in.
import { join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseStrictJson } from "../component/strict-json.ts";
import { CHECKSUM_KEY, checksumOf, renderSealed } from "../readback/sealed-json.ts";
import { nameProblem } from "../readback/text.ts";
import { writeRecordFile } from "../readback/write-record.ts";
import { isDotted, isIdent, type FlagValue } from "./vocab.ts";

export const ROWS_FILE = "rows.json";
/** How many calls a row may hold, and how far "allowed" is checked. */
export const DEFAULT_BOUND = 4;
export const MAX_BOUND = 8;

export type Says = "allowed" | "forbidden";
export type RowChoice = "keep-lean" | "change-lean" | "change-sentence";
export const SAYS: readonly Says[] = ["allowed", "forbidden"];
export const ROW_CHOICES: readonly RowChoice[] = ["keep-lean", "change-lean", "change-sentence"];
/** The one choice for a goal: approved without rows, because it does not fit the per-history form. */
export const WITHOUT_ROWS = "without-rows";

/** `draft`: given by an agent in a draft or a rehearsal, never shown as a person's. */
export type Answer = { readonly says: Says; readonly by: string; readonly draft: boolean };
/** `leanSaid`: Lean's verdict on the row when the person chose; keep-lean keeps that verdict, not whatever Lean says later. */
export type Resolution = { readonly choice: RowChoice; readonly leanSaid: Says; readonly by: string; readonly draft: boolean };
export type Flags = readonly (readonly [string, FlagValue])[];

export type NextCall = { readonly call: string; readonly answers: readonly string[]; readonly worlds: readonly Flags[] };

/** What the proof of a row's verdict is built from. The gate proves it again from this; a wrong hint only fails. */
export type Hint =
  | { readonly verdict: "forbidden"; readonly goal: number; readonly prefix: number; readonly world: Flags; readonly next?: NextCall }
  | { readonly verdict: "allowed"; readonly witness: number }
  | { readonly verdict: "undecided" };

export type Row = {
  readonly id: number;
  readonly origin: "generated" | "person";
  readonly world: Flags;
  readonly calls: readonly string[];
  readonly answers: readonly string[];
  readonly answer: Answer | null;
  readonly resolution: Resolution | null;
  readonly lean: Hint | null;
};

export type WitnessRecord = { readonly id: number; readonly table: readonly (readonly [number, string, number, string])[]; readonly sink: readonly [number, string] };

/** A goal the person approved without rows, because it does not fit the per-history form. */
export type Unrowed = { readonly goal: number; readonly by: string; readonly draft: boolean };

/** The rows part of a record: what approval.json holds under `rows`. */
export type FrozenRows = {
  readonly bound: number;
  readonly callType: string;
  readonly responseType: string;
  readonly rows: readonly Row[];
  readonly witnesses: readonly WitnessRecord[];
  readonly unrowed: readonly Unrowed[];
};

export type RowsRecord = FrozenRows & { readonly factory: 1; readonly component: string };

export function emptyRows(component: string, bound: number, callType: string, responseType: string): RowsRecord {
  return { factory: 1, component, bound, callType, responseType, rows: [], witnesses: [], unrowed: [] };
}

export function frozenPart(record: RowsRecord): FrozenRows {
  const { bound, callType, responseType, rows, witnesses, unrowed } = record;
  return { bound, callType, responseType, rows, witnesses, unrowed };
}

export function renderRows(record: RowsRecord): string {
  return renderSealed(record as unknown as Record<string, unknown>);
}

export const ROWS_KEYS: readonly string[] = ["bound", "callType", "responseType", "rows", "witnesses", "unrowed"];
const ROW_KEYS = ["id", "origin", "world", "calls", "answers", "answer", "resolution", "lean"];

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysProblem(value: Obj, allowed: readonly string[], optional: readonly string[], at: string): string | null {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key) && !optional.includes(key));
  const missing = allowed.filter((key) => !Object.hasOwn(value, key));
  if (extra.length > 0) return `${at} has an unknown key ${extra[0] ?? ""}`;
  if (missing.length > 0) return `${at} lacks the key ${missing[0] ?? ""}`;
  return null;
}

function flagsOk(value: unknown): value is Flags {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        typeof entry[0] === "string" &&
        isIdent(entry[0]) &&
        entry[0] !== "calls" &&
        (typeof entry[1] === "boolean" || (typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] >= 0) || (typeof entry[1] === "string" && isDotted(entry[1]))),
    ) &&
    new Set(value.map((entry) => (entry as unknown[])[0])).size === value.length
  );
}

/** A constructor of `type`: the type's name and one more part, as `repr` prints it. */
function constructorOf(type: string): (name: unknown) => boolean {
  return (name) => typeof name === "string" && name.startsWith(`${type}.`) && isIdent(name.slice(type.length + 1));
}

function namesOk(value: unknown, type: string): value is string[] {
  return Array.isArray(value) && value.every(constructorOf(type));
}

function wholeNumber(value: unknown, least: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= 999_999;
}

function whoProblem(value: Obj, at: string): string | null {
  if (typeof value["by"] !== "string") return `${at}.by must be a name`;
  const problem = nameProblem(value["by"]);
  if (problem !== null) return `${at}.by ${problem}`;
  if (typeof value["draft"] !== "boolean") return `${at}.draft must be true or false`;
  return null;
}

function hintProblem(lean: unknown, row: Obj, callType: string, responseType: string, witnessCount: number, at: string): string | null {
  if (lean === null) return null;
  if (!isObject(lean)) return `${at}.lean is not a hint`;
  const verdict = lean["verdict"];
  if (verdict === "undecided") return keysProblem(lean, ["verdict"], [], `${at}.lean`);
  if (verdict === "allowed") {
    const keys = keysProblem(lean, ["verdict", "witness"], [], `${at}.lean`);
    if (keys !== null) return keys;
    if (!wholeNumber(lean["witness"], 1) || lean["witness"] > witnessCount) return `${at}.lean.witness must name one of the ${witnessCount} witnesses`;
    return null;
  }
  if (verdict !== "forbidden") return `${at}.lean.verdict must be forbidden, allowed or undecided`;
  const keys = keysProblem(lean, ["verdict", "goal", "prefix", "world"], ["next"], `${at}.lean`);
  if (keys !== null) return keys;
  const length = Array.isArray(row["calls"]) ? row["calls"].length : 0;
  if (!wholeNumber(lean["goal"], 1)) return `${at}.lean.goal must be a goal number`;
  if (!wholeNumber(lean["prefix"], 0) || lean["prefix"] > length) return `${at}.lean.prefix must be a whole number from 0 to the row's length`;
  if (!flagsOk(lean["world"])) return `${at}.lean.world is not a list of [flag, value]`;
  const next = lean["next"];
  if (next === undefined) return null;
  if (!isObject(next) || keysProblem(next, ["call", "answers", "worlds"], [], "") !== null) return `${at}.lean.next is not {call, answers, worlds}`;
  if (!constructorOf(callType)(next["call"]) || !namesOk(next["answers"], responseType)) return `${at}.lean.next names a call or an answer that is not a constructor of ${callType} or ${responseType}`;
  if (!Array.isArray(next["worlds"]) || next["worlds"].length !== (next["answers"] as unknown[]).length || !next["worlds"].every(flagsOk)) return `${at}.lean.next.worlds must hold one list of [flag, value] per answer`;
  if (lean["prefix"] !== length) return `${at}.lean.prefix must be the row's length when the row is decided through one more call`;
  return null;
}

/**
 * The rows part of `value`, checked strictly enough that nothing in it can reach Lean as anything
 * but data: every call and answer is a constructor name of the record's own types, every flag a
 * Bool, a whole number or a dotted name. And the blindness rule: while a row is unanswered, no row
 * carries a hint and there is no witness.
 */
export function rowsShape(value: Obj, where: string): { rows: FrozenRows | null; problems: string[] } {
  const problems: string[] = [];
  const bound = value["bound"];
  if (!wholeNumber(bound, 1) || bound > MAX_BOUND) problems.push(`${where}: bound must be a whole number from 1 to ${MAX_BOUND}`);
  for (const key of ["callType", "responseType"]) if (typeof value[key] !== "string" || !isDotted(value[key])) problems.push(`${where}: ${key} must be a Lean name`);
  const callType = typeof value["callType"] === "string" ? value["callType"] : "";
  const responseType = typeof value["responseType"] === "string" ? value["responseType"] : "";
  const witnessList = Array.isArray(value["witnesses"]) ? (value["witnesses"] as unknown[]) : null;
  if (witnessList === null) problems.push(`${where}: witnesses must be a list`);
  const rowList = Array.isArray(value["rows"]) ? (value["rows"] as unknown[]) : null;
  if (rowList === null) problems.push(`${where}: rows must be a list`);
  (rowList ?? []).forEach((row, index) => {
    const at = `${where}: rows[${index}]`;
    if (!isObject(row)) {
      problems.push(`${at} is not an object`);
      return;
    }
    const keys = keysProblem(row, ROW_KEYS, [], at);
    if (keys !== null) {
      problems.push(keys);
      return;
    }
    if (row["id"] !== index + 1) problems.push(`${at}.id must be ${index + 1}`);
    if (row["origin"] !== "generated" && row["origin"] !== "person") problems.push(`${at}.origin must be generated or person`);
    if (!flagsOk(row["world"])) problems.push(`${at}.world is not a list of [flag, value]`);
    if (!namesOk(row["calls"], callType) || !namesOk(row["answers"], responseType)) problems.push(`${at}: calls and answers must be lists of constructors of ${callType} and ${responseType}`);
    else if (row["calls"].length !== row["answers"].length) problems.push(`${at}: one answer per call`);
    else if (wholeNumber(bound, 1) && row["calls"].length > bound) problems.push(`${at} has more calls than the bound`);
    const answer = row["answer"];
    if (answer !== null) {
      if (!isObject(answer) || keysProblem(answer, ["says", "by", "draft"], [], "") !== null || !SAYS.includes(answer["says"] as Says)) problems.push(`${at}.answer is not {says, by, draft}`);
      else {
        const who = whoProblem(answer, `${at}.answer`);
        if (who !== null) problems.push(who);
      }
    }
    const resolution = row["resolution"];
    if (resolution !== null) {
      if (!isObject(resolution) || keysProblem(resolution, ["choice", "leanSaid", "by", "draft"], [], "") !== null || !ROW_CHOICES.includes(resolution["choice"] as RowChoice) || !SAYS.includes(resolution["leanSaid"] as Says)) problems.push(`${at}.resolution is not {choice, leanSaid, by, draft}`);
      else {
        const who = whoProblem(resolution, `${at}.resolution`);
        if (who !== null) problems.push(who);
        if (answer === null) problems.push(`${at} has a choice and no answer`);
        else if (isObject(answer) && answer["says"] === resolution["leanSaid"]) problems.push(`${at} has a choice about a verdict its answer agrees with`);
      }
    }
    const hint = hintProblem(row["lean"], row, callType, responseType, witnessList?.length ?? 0, at);
    if (hint !== null) problems.push(hint);
    else if (row["lean"] !== null && answer === null) problems.push(`${at} carries Lean's verdict and no answer`);
  });
  (witnessList ?? []).forEach((witness, index) => {
    const at = `${where}: witnesses[${index}]`;
    const good =
      isObject(witness) &&
      keysProblem(witness, ["id", "table", "sink"], [], "") === null &&
      witness["id"] === index + 1 &&
      Array.isArray(witness["table"]) &&
      witness["table"].every((entry) => Array.isArray(entry) && entry.length === 4 && wholeNumber(entry[0], 0) && constructorOf(callType)(entry[1]) && wholeNumber(entry[2], 0) && constructorOf(responseType)(entry[3])) &&
      Array.isArray(witness["sink"]) &&
      witness["sink"].length === 2 &&
      wholeNumber(witness["sink"][0], 0) &&
      constructorOf(responseType)(witness["sink"][1]);
    if (!good) problems.push(`${at} is not a table of [state, call, state, answer] and a sink [state, answer]`);
  });
  const unrowedList = Array.isArray(value["unrowed"]) ? (value["unrowed"] as unknown[]) : null;
  if (unrowedList === null) problems.push(`${where}: unrowed must be a list`);
  (unrowedList ?? []).forEach((entry, index) => {
    const at = `${where}: unrowed[${index}]`;
    if (!isObject(entry) || keysProblem(entry, ["goal", "by", "draft"], [], "") !== null || !wholeNumber(entry["goal"], 1)) problems.push(`${at} is not {goal, by, draft}`);
    else {
      const who = whoProblem(entry, at);
      if (who !== null) problems.push(who);
      const previous = (unrowedList ?? [])[index - 1];
      if (isObject(previous) && wholeNumber(previous["goal"], 1) && previous["goal"] >= entry["goal"]) problems.push(`${where}: unrowed must name each goal once, in increasing order`);
    }
  });
  if (problems.length > 0 || rowList === null || witnessList === null || unrowedList === null) return { rows: null, problems };
  const rows = rowList as unknown as Row[];
  // Blindness: nothing that reveals a verdict while a row waits for its answer.
  if (rows.some((row) => row.answer === null) && (rows.some((row) => row.lean !== null) || witnessList.length > 0)) {
    problems.push(`${where}: a row is unanswered while the record holds Lean's verdict on another row or a witness, which would show a verdict before the answer`);
    return { rows: null, problems };
  }
  return {
    rows: { bound: bound as number, callType, responseType, rows, witnesses: witnessList as unknown as WitnessRecord[], unrowed: unrowedList as unknown as Unrowed[] },
    problems,
  };
}

/**
 * The record in `text`. The checksum catches an edit by hand; it is not a signature. A text that
 * is not byte for byte what `renderRows` writes for the same content is refused too: one record,
 * one byte form.
 */
export function parseRows(text: string, component: string): Result<RowsRecord> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${ROWS_FILE} ${problem}`));
  if (!isObject(json.value)) return fail([`${ROWS_FILE} is not a JSON object`]);
  const value = json.value as Obj;
  const problems: string[] = [];
  const keys = ["factory", "component", ...ROWS_KEYS, CHECKSUM_KEY];
  for (const key of Object.keys(value)) if (!keys.includes(key)) problems.push(`${ROWS_FILE}: unknown key ${key}`);
  if (value["factory"] !== 1) problems.push(`${ROWS_FILE}: factory must be 1`);
  if (value["component"] !== component) problems.push(`${ROWS_FILE}: component must be ${component}`);
  const shape = rowsShape(value, ROWS_FILE);
  problems.push(...shape.problems);
  if (problems.length > 0 || shape.rows === null) return fail(problems);
  const record: RowsRecord = { factory: 1, component, ...shape.rows };
  if (value[CHECKSUM_KEY] !== checksumOf(record as unknown as Record<string, unknown>)) return fail([`${ROWS_FILE}: the checksum does not match the content, so something other than rows.ts changed the file`]);
  if (renderRows(record) !== text) return fail([`${ROWS_FILE} is not byte for byte what rows.ts writes`]);
  return ok(record);
}

export function readRows(dir: string, component: string): Result<RowsRecord | null> {
  const file = readTextFile(join(dir, ROWS_FILE), ROWS_FILE);
  if (file.kind === "absent") return ok(null);
  if (file.kind === "problem") return fail([file.problem]);
  return parseRows(file.text, component);
}

/** Writes the record after checking that the strict reader accepts what is written. Null when written. */
export function writeRows(dir: string, record: RowsRecord): string | null {
  const text = renderRows(record);
  const check = parseRows(text, record.component);
  if (!check.ok) return `the record would not be readable, so nothing was written: ${check.problems[0] ?? ""}`;
  return writeRecordFile(dir, ROWS_FILE, text);
}

/** The record with every hint and every witness taken out: what `generate` and `add` leave behind. */
export function withoutVerdicts(record: RowsRecord): RowsRecord {
  return { ...record, rows: record.rows.map((row) => ({ ...row, lean: null })), witnesses: [] };
}

/**
 * The answer that counts: the person's, or, where the person kept the Lean after a mismatch, the
 * verdict Lean gave then. Never whatever Lean says now: a goal that changed after the choice is a
 * mismatch again.
 */
export function effectiveSays(row: Row): Says | null {
  if (row.answer === null) return null;
  if (row.resolution?.choice === "keep-lean") return row.resolution.leanSaid;
  return row.answer.says;
}

/** The goals that rows must clear: every goal of factory.json the person did not approve without rows. */
export function rowedGoals(goalIds: readonly number[], rows: FrozenRows): number[] {
  const unrowed = new Set(rows.unrowed.map((entry) => entry.goal));
  return goalIds.filter((goal) => !unrowed.has(goal));
}

/** The answers, choices and approvals without rows an agent gave as a draft, in words; null when there is none. */
export function draftWords(rows: FrozenRows): string | null {
  const parts = [
    [rows.rows.filter((row) => row.answer?.draft === true).length, "answer"],
    [rows.rows.filter((row) => row.resolution?.draft === true).length, "choice"],
    [rows.unrowed.filter((entry) => entry.draft).length, "approval without rows"],
  ] as const;
  const named = parts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${n === 1 ? what : what === "approval without rows" ? "approvals without rows" : `${what}s`}`);
  if (named.length === 0) return null;
  const list = named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1] ?? ""}`;
  return `${list} ${named.length === 1 && parts.filter(([n]) => n > 0)[0]?.[0] === 1 ? "is" : "are"} an agent's draft, not a person's`;
}
