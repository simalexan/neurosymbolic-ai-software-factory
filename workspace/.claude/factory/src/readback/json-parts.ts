// Field checks shared by the strict readers of readback.json and approval.json. Each one returns
// the typed value, or adds one problem line and returns null, like the component model's checks.
import { inside, objectWithKeys, positiveIntegerField, shown, stringField, type Where } from "../component/json-fields.ts";
import type { JsonObject, JsonValue } from "../component/strict-json.ts";
import { sentenceProblem } from "../spec/sentence.ts";
import type { Against } from "./snapshot.ts";
import { nameProblem, textProblem } from "./text.ts";

const DIGEST = /^[0-9a-f]{64}$/;

function at(where: Where, key: string): string {
  return `${where.file}: ${where.path}${key}`;
}

export function digestField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  if (DIGEST.test(value)) return value;
  problems.push(`${at(where, key)} must be 64 lowercase hex digits, found ${shown(value)}`);
  return null;
}

export function oneOfField<T extends string>(object: JsonObject, key: string, where: Where, allowed: readonly T[], problems: string[]): T | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  const found = allowed.find((candidate) => candidate === value);
  if (found !== undefined) return found;
  problems.push(`${at(where, key)} must be one of ${allowed.join(", ")}, found ${shown(value)}`);
  return null;
}

/** Text of several lines: a reading or a finding. */
export function textField(object: JsonObject, key: string, where: Where, maxChars: number, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  const problem = textProblem(value, maxChars);
  if (problem === null) return value;
  problems.push(`${at(where, key)} ${problem}`);
  return null;
}

export function nameField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  const problem = nameProblem(value);
  if (problem === null) return value;
  problems.push(`${at(where, key)} ${problem}`);
  return null;
}

/** A goal sentence, held to the rule goals.md and Spec.lean hold it to. */
export function goalSentenceField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  const problem = sentenceProblem(value);
  if (problem === null) return value;
  problems.push(`${at(where, key)}: ${problem}`);
  return null;
}

/** A goal number, or null where the file says null. `undefined` when the value is neither. */
export function goalOrNullField(object: JsonObject, key: string, where: Where, problems: string[]): number | null | undefined {
  if (Object.hasOwn(object, key) && object[key] === null) return null;
  return positiveIntegerField(object, key, where, problems) ?? undefined;
}

const AGAINST_KEYS = ["spec", "goals", "world"];

export function againstField(value: JsonValue | undefined, what: string, where: Where, problems: string[]): Against | null {
  const here = inside(where, "against");
  const object = objectWithKeys(value, what, here, AGAINST_KEYS, problems);
  if (object === null) return null;
  const spec = digestField(object, "spec", here, problems);
  const goals = digestField(object, "goals", here, problems);
  const world = digestField(object, "world", here, problems);
  return spec === null || goals === null || world === null ? null : { spec, goals, world };
}
