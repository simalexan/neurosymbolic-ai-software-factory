// Field checks shared by the strict readers of factory.json, wrong.json and model.json.
// Each check either returns the typed value or adds one problem line and returns null, so a
// reader can check every field of a broken file and report all of it at once.
import { compareCodeUnits } from "../util/paths.ts";
import { hasControlCharacter, printable } from "./control-chars.ts";
import { isLeanName } from "./lean-name.ts";
import type { JsonObject, JsonValue } from "./strict-json.ts";

/** Where a check is: the file's name and the path inside it, for example "factory.json" and "goals[0].". */
export type Where = { readonly file: string; readonly path: string };

export function inside(where: Where, step: string): Where {
  return { file: where.file, path: `${where.path}${step}.` };
}

function at(where: Where, key: string): string {
  return `${where.file}: ${where.path}${key}`;
}

/** A found value in a problem line: short, one line, printable ASCII only. */
export function shown(value: JsonValue | undefined): string {
  if (value === undefined) return "nothing";
  const text = printable(JSON.stringify(value));
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The object, after one problem line per unknown key and per missing key. Null when it is not an object. */
export function objectWithKeys(value: JsonValue | undefined, what: string, where: Where, keys: readonly string[], problems: string[]): JsonObject | null {
  if (!isObject(value)) {
    problems.push(`${where.file}: ${what} must be an object, found ${shown(value)}`);
    return null;
  }
  for (const key of Object.keys(value).sort(compareCodeUnits)) {
    if (!keys.includes(key)) problems.push(`${at(where, key)} is an unknown key`);
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) problems.push(`${at(where, key)} is missing`);
  }
  return value;
}

/** Missing keys were reported by objectWithKeys; every field check stays silent about them. */
function present(object: JsonObject, key: string): boolean {
  return Object.hasOwn(object, key);
}

export function stringField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  if (!present(object, key)) return null;
  const value = object[key];
  if (typeof value === "string") return value;
  problems.push(`${at(where, key)} must be a string, found ${shown(value)}`);
  return null;
}

export function leanNameField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  if (isLeanName(value)) return value;
  problems.push(`${at(where, key)} must be a Lean name (identifiers of letters, digits, underscore and prime, joined by dots), found ${shown(value)}`);
  return null;
}

/** A plain sentence: not empty, one line, no space at either end. */
export function sentenceField(object: JsonObject, key: string, where: Where, problems: string[]): string | null {
  const value = stringField(object, key, where, problems);
  if (value === null) return null;
  if (value !== "" && value === value.trim() && !hasControlCharacter(value)) return value;
  problems.push(`${at(where, key)} must be one line of text with no space at either end, found ${shown(value)}`);
  return null;
}

export function booleanField(object: JsonObject, key: string, where: Where, problems: string[]): boolean | null {
  if (!present(object, key)) return null;
  const value = object[key];
  if (typeof value === "boolean") return value;
  problems.push(`${at(where, key)} must be true or false, found ${shown(value)}`);
  return null;
}

export function positiveIntegerField(object: JsonObject, key: string, where: Where, problems: string[]): number | null {
  if (!present(object, key)) return null;
  const value = object[key];
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  problems.push(`${at(where, key)} must be a whole number from 1 up, found ${shown(value)}`);
  return null;
}

export function arrayField(object: JsonObject, key: string, where: Where, problems: string[]): JsonValue[] | null {
  if (!present(object, key)) return null;
  const value = object[key];
  if (Array.isArray(value)) return value;
  problems.push(`${at(where, key)} must be a list, found ${shown(value)}`);
  return null;
}

/** One problem line per value that is named in more than one place. `named` pairs a place with its value. */
export function reportRepeats(file: string, what: string, named: readonly (readonly [string, string])[], problems: string[], fold: (value: string) => string = (value) => value): void {
  const places = new Map<string, string[]>();
  for (const [place, value] of named) {
    const key = fold(value);
    places.set(key, [...(places.get(key) ?? []), `${place} ${JSON.stringify(value)}`]);
  }
  for (const list of places.values()) {
    if (list.length > 1) problems.push(`${file}: ${what} is used more than once: ${list.join(", ")}`);
  }
}
