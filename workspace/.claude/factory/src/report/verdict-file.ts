// The strict reader of a verdict file (the `Verdict` of types.ts, as a gate writes it with --json).
//
// A verdict file is the report's only source for what a gate decided, so the reader takes nothing
// on trust that it can check: every key known, every value of its type, the component and the
// gate the ones the report was asked about. What it cannot check is where the file came from. A
// file written by hand in this form reads like one written by the gate; the report says so.
import { arrayField, booleanField, inside, objectWithKeys, positiveIntegerField, reportRepeats, shown, stringField, type Where } from "../component/json-fields.ts";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseStrictJson, type JsonObject } from "../component/strict-json.ts";
import type { Check, GateName, GoalStatus, ObservedStatus, Verdict, VerdictAnswer } from "../types.ts";

/** What became of the verdict file a report was pointed at. */
export type VerdictRead =
  | { kind: "not-given" }
  | { kind: "missing" }
  | { kind: "unusable"; problems: string[] }
  | { kind: "verdict"; verdict: Verdict };

const VERDICT_KEYS = ["factory", "component", "gate", "verdict", "level", "checks", "goals", "wrong", "answers", "lean", "inputs"];
/** A connect verdict has one key more, and only a connect verdict has it. */
const CONNECT_KEYS = [...VERDICT_KEYS, "observed"];
const OBSERVED_KEYS = ["goal", "status"];
const OBSERVED_STATUSES: readonly ObservedStatus[] = ["holds", "broken", "unproven"];
const GATES: readonly GateName[] = ["proof", "evidence", "connect"];
const CHECK_KEYS = ["id", "ok", "detail"];
const GOAL_KEYS = ["id", "status"];
const WRONG_KEYS = ["name", "goal", "proven"];
const ANSWER_KEYS = ["question", "without", "answer"];

const GOAL_STATUSES: readonly GoalStatus[] = ["proven", "false as written", "refuted for this implementation", "unproven"];
const ANSWERS: readonly VerdictAnswer["answer"][] = ["no", "yes", "unchecked"];
const SHA256 = /^[0-9a-f]{64}$/;

function oneOf<T extends string>(object: JsonObject, key: string, allowed: readonly T[], where: Where, problems: string[]): T | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  const match = allowed.find((candidate) => candidate === value);
  if (match !== undefined) return match;
  problems.push(`${where.file}: ${where.path}${key} must be one of ${allowed.map((candidate) => JSON.stringify(candidate)).join(", ")}, found ${shown(value)}`);
  return null;
}

function nonEmpty(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null || value !== "") return value;
  problems.push(`${where.file}: ${where.path}${key} must not be empty`);
  return null;
}

function entries<T>(top: JsonObject, key: string, keys: readonly string[], where: Where, problems: string[], read: (object: JsonObject, here: Where) => T | null): T[] | null {
  const list = arrayField(top, key, where, problems);
  if (list === null) return null;
  const out: T[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `${key}[${index}]`);
    const object = objectWithKeys(entry, `${key}[${index}]`, here, keys, problems);
    const value = object === null ? null : read(object, here);
    if (value !== null) out.push(value);
  });
  return out.length === list.length ? out : null;
}

/**
 * The verdict in `text`, when it is a verdict of `expected.gate` for `expected.component`.
 * Problem lines start with `file`, which is only what they call the text (never a path).
 */
export function parseVerdict(text: string, expected: { component: string; gate: GateName }, file: string = `${expected.gate} verdict`): Result<Verdict> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${file} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file, path: "" };
  // The keys follow the gate the file names: twelve for a connect verdict, eleven for the other two.
  const named = typeof json.value === "object" && json.value !== null && !Array.isArray(json.value) ? json.value["gate"] : undefined;
  const top = objectWithKeys(json.value, "the file", where, named === "connect" ? CONNECT_KEYS : VERDICT_KEYS, problems);
  if (top === null) return fail(problems);

  if (Object.hasOwn(top, "factory") && top["factory"] !== 1) problems.push(`${file}: factory must be 1, found ${shown(top["factory"])}`);
  const component = stringField(top, "component", where, problems);
  if (component !== null && component !== expected.component) problems.push(`${file}: it is a verdict for the component ${shown(component)}, not for ${shown(expected.component)}`);
  const gate = oneOf<GateName>(top, "gate", GATES, where, problems);
  if (gate !== null && gate !== expected.gate) problems.push(`${file}: it is a verdict of the ${gate} gate, not of the ${expected.gate} gate`);
  const verdict = oneOf(top, "verdict", ["green", "red"] as const, where, problems);
  const level = oneOf(top, "level", ["standard", "paranoid"] as const, where, problems);

  const checks = entries<Check>(top, "checks", CHECK_KEYS, where, problems, (object, here) => {
    const id = nonEmpty(object, "id", here, problems);
    const passed = booleanField(object, "ok", here, problems);
    const detail = stringField(object, "detail", here, problems);
    return id === null || passed === null || detail === null ? null : { id, ok: passed, detail };
  });
  const goals = entries(top, "goals", GOAL_KEYS, where, problems, (object, here) => {
    const id = positiveIntegerField(object, "id", here, problems);
    const status = oneOf(object, "status", GOAL_STATUSES, here, problems);
    return id === null || status === null ? null : { id, status };
  });
  const wrong = entries(top, "wrong", WRONG_KEYS, where, problems, (object, here) => {
    const name = nonEmpty(object, "name", here, problems);
    const goal = positiveIntegerField(object, "goal", here, problems);
    const proven = booleanField(object, "proven", here, problems);
    return name === null || goal === null || proven === null ? null : { name, goal, proven };
  });
  const answers = entries<VerdictAnswer>(top, "answers", ANSWER_KEYS, where, problems, (object, here) => {
    const question = nonEmpty(object, "question", here, problems);
    const without = !Object.hasOwn(object, "without") || object["without"] === null ? null : nonEmpty(object, "without", here, problems);
    const withoutIsBad = Object.hasOwn(object, "without") && object["without"] !== null && without === null;
    const answer = oneOf(object, "answer", ANSWERS, here, problems);
    return question === null || withoutIsBad || answer === null ? null : { question, without, answer };
  });
  const observed = named !== "connect" ? [] : entries(top, "observed", OBSERVED_KEYS, where, problems, (object, here) => {
    const goal = positiveIntegerField(object, "goal", here, problems);
    const status = oneOf(object, "status", OBSERVED_STATUSES, here, problems);
    return goal === null || status === null ? null : { goal, status };
  });
  const lean = nonEmpty(top, "lean", where, problems);
  const inputs = stringField(top, "inputs", where, problems);
  if (inputs !== null && !SHA256.test(inputs)) problems.push(`${file}: inputs must be 64 lowercase hexadecimal digits, found ${shown(inputs)}`);

  // One line per goal, per wrong version and per answer: with two, the report would have to pick.
  reportRepeats(file, "a goal id", (goals ?? []).map((goal, index) => [`goals[${index}].id`, String(goal.id)] as const), problems);
  reportRepeats(file, "a wrong version", (wrong ?? []).map((entry, index) => [`wrong[${index}].name`, entry.name] as const), problems);
  reportRepeats(file, "an answer", (answers ?? []).map((entry, index) => [`answers[${index}]`, `${entry.question} without ${entry.without ?? "nothing"}`] as const), problems);
  reportRepeats(file, "an observed goal", (observed ?? []).map((entry, index) => [`observed[${index}].goal`, String(entry.goal)] as const), problems);

  if (gate === "proof" && answers !== null && answers.length > 0) problems.push(`${file}: a proof verdict lists no answers, found ${answers.length}`);
  if (gate === "evidence" && goals !== null && goals.length > 0) problems.push(`${file}: an evidence verdict lists no goals, found ${goals.length}`);
  if (gate === "evidence" && wrong !== null && wrong.length > 0) problems.push(`${file}: an evidence verdict lists no wrong versions, found ${wrong.length}`);
  if (gate === "connect") {
    for (const [key, list] of [["goals", goals], ["wrong", wrong], ["answers", answers]] as const) {
      if (list !== null && list.length > 0) problems.push(`${file}: a connect verdict lists nothing under ${key}, found ${list.length}`);
    }
  }

  if (problems.length > 0) return fail(problems);
  if (component === null || gate === null || verdict === null || level === null || checks === null || goals === null || wrong === null || answers === null || observed === null || lean === null || inputs === null) {
    // Unreachable while every null above comes with a problem line; kept so a future gap fails closed.
    return fail([`${file} could not be read`]);
  }
  const base = { factory: 1 as const, component, gate, verdict, level, checks, goals, wrong, answers, lean, inputs };
  return ok(gate === "connect" ? { ...base, observed } : base);
}

/** Reads the verdict file at `path`; `undefined` means no file was named. Nothing is thrown. */
export function readVerdictFile(path: string | undefined, expected: { component: string; gate: GateName }): VerdictRead {
  if (path === undefined) return { kind: "not-given" };
  const label = `${expected.gate} verdict`;
  const file = readTextFile(path, label);
  if (file.kind === "absent") return { kind: "missing" };
  if (file.kind === "problem") return { kind: "unusable", problems: [file.problem] };
  const parsed = parseVerdict(file.text, expected, label);
  return parsed.ok ? { kind: "verdict", verdict: parsed.value } : { kind: "unusable", problems: parsed.problems };
}
