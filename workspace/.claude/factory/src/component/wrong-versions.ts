// The strict reader of wrong.json: the wrong versions a writer agent wrote on purpose (step 8).
import { join } from "node:path";
import type { WrongVersion, WrongVersions } from "../types.ts";
import { readManifest } from "./factory-json.ts";
import { arrayField, inside, leanNameField, objectWithKeys, positiveIntegerField, reportRepeats, sentenceField, shown, stringField, type Where } from "./json-fields.ts";
import { isLeanIdentifier } from "./lean-name.ts";
import { readTextFile } from "./read-text.ts";
import { fail, ok, type Result } from "./result.ts";
import { parseStrictJson } from "./strict-json.ts";

export const WRONG_FILE = "wrong.json";

const TOP_KEYS = ["wrong"];
const ENTRY_KEYS = ["name", "mistake", "implementation", "goal", "theorem"];

/**
 * The wrong versions in `text`. `goalIds` are the goal ids of the manifest; every `goal` must be
 * one of them. Pass null to skip that comparison when no manifest is at hand.
 */
export function parseWrongVersions(text: string, goalIds: readonly number[] | null): Result<WrongVersions> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${WRONG_FILE} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file: WRONG_FILE, path: "" };
  const top = objectWithKeys(json.value, "the file", where, TOP_KEYS, problems);
  if (top === null) return fail(problems);
  const list = arrayField(top, "wrong", where, problems);
  if (list === null) return fail(problems);

  const wrong: WrongVersion[] = [];
  const names: [string, string][] = [];
  const theorems: [string, string][] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `wrong[${index}]`);
    const object = objectWithKeys(entry, `wrong[${index}]`, here, ENTRY_KEYS, problems);
    if (object === null) return;
    let name = stringField(object, "name", here, problems);
    // The name is the tail of a Lean constant (Wrong.<name>) and of a check id (wrong:<name>).
    if (name !== null && !(isLeanIdentifier(name) && /^[A-Za-z]/.test(name))) {
      problems.push(`${WRONG_FILE}: wrong[${index}].name must start with a letter and hold letters, digits, underscore and prime only, found ${shown(name)}`);
      name = null;
    }
    const mistake = sentenceField(object, "mistake", here, problems);
    const implementation = leanNameField(object, "implementation", here, problems);
    const goal = positiveIntegerField(object, "goal", here, problems);
    if (goal !== null && goalIds !== null && !goalIds.includes(goal)) problems.push(`${WRONG_FILE}: wrong[${index}].goal is ${goal}, and factory.json has no goal ${goal}`);
    const theorem = leanNameField(object, "theorem", here, problems);
    if (implementation !== null && implementation === theorem) problems.push(`${WRONG_FILE}: wrong[${index}] uses one Lean name as its implementation and its theorem`);
    if (name !== null) names.push([`wrong[${index}].name`, name]);
    if (theorem !== null) theorems.push([`wrong[${index}].theorem`, theorem]);
    if (name !== null && mistake !== null && implementation !== null && goal !== null && theorem !== null) wrong.push({ name, mistake, implementation, goal, theorem });
  });
  reportRepeats(WRONG_FILE, "a name", names, problems);
  reportRepeats(WRONG_FILE, "a theorem", theorems, problems);

  if (problems.length > 0) return fail(problems);
  return ok({ wrong });
}

/**
 * The wrong versions of the component in `dir`. An absent wrong.json is an empty list. When the
 * file lists anything, each `goal` is checked against factory.json, so a broken factory.json is
 * a problem here too: the reader does not hand out wrong versions it could not check.
 */
export function readWrongVersions(dir: string): Result<WrongVersions> {
  const file = readTextFile(join(dir, WRONG_FILE), WRONG_FILE);
  if (file.kind === "absent") return ok({ wrong: [] });
  if (file.kind === "problem") return fail([file.problem]);
  const manifest = readManifest(dir);
  const parsed = parseWrongVersions(file.text, manifest.ok ? manifest.value.goals.map((goal) => goal.id) : null);
  if (!parsed.ok || manifest.ok || parsed.value.wrong.length === 0) return parsed;
  return fail([`${WRONG_FILE}: its goal numbers cannot be checked while factory.json has problems`]);
}
