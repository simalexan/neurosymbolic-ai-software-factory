// The strict reader of model.json: the machine the search tool explores, its switches and the
// questions asked of it (steps 10 to 12).
import { join } from "node:path";
import type { ModelFile, ModelQuestion, ModelSwitch } from "../types.ts";
import { hasControlCharacter } from "./control-chars.ts";
import { arrayField, inside, leanNameField, objectWithKeys, reportRepeats, sentenceField, shown, stringField, type Where } from "./json-fields.ts";
import { readTextFile } from "./read-text.ts";
import { fail, ok, type Result } from "./result.ts";
import { parseStrictJson, type JsonObject } from "./strict-json.ts";

export const MODEL_FILE = "model.json";

const MODEL_KEYS = ["state", "event", "machine", "bounds", "switches", "questions"];
const SWITCH_KEYS = ["id", "kind", "sentence", "machine"];
const QUESTION_KEYS = ["id", "sentence", "bad"];

// A question id is the head of a Lean identifier and of a file name (Certs/<question>_<switch>.lean),
// so it starts with a letter. A switch id only ever follows an underscore.
const QUESTION_ID = /^[A-Za-z][A-Za-z0-9]*$/;
const SWITCH_ID = /^[A-Za-z0-9]+$/;
/** The certificate of the full machine is <question>_all, so no switch may claim that name. */
const FULL_MACHINE = "all";

function foldCase(value: string): string {
  return value.toLowerCase();
}

function switches(top: JsonObject, where: Where, problems: string[]): ModelSwitch[] | null {
  const list = arrayField(top, "switches", where, problems);
  if (list === null) return null;
  const out: ModelSwitch[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `switches[${index}]`);
    const object = objectWithKeys(entry, `switches[${index}]`, here, SWITCH_KEYS, problems);
    if (object === null) return;
    let id = stringField(object, "id", here, problems);
    if (id !== null && !SWITCH_ID.test(id)) {
      problems.push(`${MODEL_FILE}: switches[${index}].id must hold letters and digits only, found ${shown(id)}`);
      id = null;
    } else if (id !== null && foldCase(id) === FULL_MACHINE) {
      problems.push(`${MODEL_FILE}: switches[${index}].id may not be ${shown(id)}: "${FULL_MACHINE}" names the full machine`);
      id = null;
    }
    const kindText = stringField(object, "kind", here, problems);
    const kind = kindText === "rule" || kindText === "assumption" ? kindText : null;
    if (kindText !== null && kind === null) problems.push(`${MODEL_FILE}: switches[${index}].kind must be "rule" or "assumption", found ${shown(kindText)}`);
    const sentence = sentenceField(object, "sentence", here, problems);
    const machine = leanNameField(object, "machine", here, problems);
    if (id !== null && kind !== null && sentence !== null && machine !== null) out.push({ id, kind, sentence, machine });
  });
  return out.length === list.length ? out : null;
}

function questions(top: JsonObject, where: Where, problems: string[]): ModelQuestion[] | null {
  const list = arrayField(top, "questions", where, problems);
  if (list === null) return null;
  // An evidence gate over no questions would be green and say nothing.
  if (list.length === 0) problems.push(`${MODEL_FILE}: questions must list at least one question`);
  const out: ModelQuestion[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `questions[${index}]`);
    const object = objectWithKeys(entry, `questions[${index}]`, here, QUESTION_KEYS, problems);
    if (object === null) return;
    let id = stringField(object, "id", here, problems);
    if (id !== null && !QUESTION_ID.test(id)) {
      problems.push(`${MODEL_FILE}: questions[${index}].id must start with a letter and hold letters and digits only, found ${shown(id)}`);
      id = null;
    }
    const sentence = sentenceField(object, "sentence", here, problems);
    const bad = leanNameField(object, "bad", here, problems);
    if (id !== null && sentence !== null && bad !== null) out.push({ id, sentence, bad });
  });
  return out.length === list.length ? out : null;
}

function bounds(top: JsonObject, where: Where, problems: string[]): string[] | null {
  const list = arrayField(top, "bounds", where, problems);
  if (list === null) return null;
  const out: string[] = [];
  list.forEach((entry, index) => {
    if (typeof entry === "string" && entry !== "" && entry === entry.trim() && !hasControlCharacter(entry)) out.push(entry);
    else problems.push(`${MODEL_FILE}: bounds[${index}] must be one line of text with no space at either end, found ${shown(entry)}`);
  });
  reportRepeats(where.file, "a bound", out.map((bound, index) => [`bounds[${index}]`, bound] as const), problems);
  return out.length === list.length ? out : null;
}

export function parseModelFile(text: string): Result<ModelFile> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${MODEL_FILE} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file: MODEL_FILE, path: "" };
  const top = objectWithKeys(json.value, "the file", where, MODEL_KEYS, problems);
  if (top === null) return fail(problems);

  const state = leanNameField(top, "state", where, problems);
  const event = leanNameField(top, "event", where, problems);
  const machine = leanNameField(top, "machine", where, problems);
  const boundList = bounds(top, where, problems);
  const switchList = switches(top, where, problems);
  const questionList = questions(top, where, problems);

  // Ids become file names: Q1 and q1 are one file on a Mac and two on Linux.
  reportRepeats(MODEL_FILE, "a switch id (compared without case)", (switchList ?? []).map((entry, index) => [`switches[${index}].id`, entry.id] as const), problems, foldCase);
  reportRepeats(MODEL_FILE, "a question id (compared without case)", (questionList ?? []).map((entry, index) => [`questions[${index}].id`, entry.id] as const), problems, foldCase);
  // A switch whose machine is the full machine removes nothing, and its rule would be reported as
  // holding up nothing; a question that reuses another's predicate answers the wrong sentence.
  const named: [string, string][] = [];
  if (state !== null) named.push(["state", state]);
  if (event !== null) named.push(["event", event]);
  if (machine !== null) named.push(["machine", machine]);
  (switchList ?? []).forEach((entry, index) => named.push([`switches[${index}].machine`, entry.machine]));
  (questionList ?? []).forEach((entry, index) => named.push([`questions[${index}].bad`, entry.bad]));
  reportRepeats(MODEL_FILE, "a Lean name", named, problems);

  if (problems.length > 0) return fail(problems);
  if (state === null || event === null || machine === null || boundList === null || switchList === null || questionList === null) {
    // Unreachable while every null above comes with a problem line; kept so a future gap fails closed.
    return fail([`${MODEL_FILE} could not be read`]);
  }
  return ok({ state, event, machine, bounds: boundList, switches: switchList, questions: questionList });
}

/** The model of the component in `dir`, or null when it has no model.json (the model is optional). */
export function readModelFile(dir: string): Result<ModelFile | null> {
  const file = readTextFile(join(dir, MODEL_FILE), MODEL_FILE);
  if (file.kind === "absent") return ok(null);
  if (file.kind === "problem") return fail([file.problem]);
  return parseModelFile(file.text);
}
