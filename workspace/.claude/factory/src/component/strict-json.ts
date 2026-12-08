// JSON with one extra rule: an object may not name a key twice.
// JSON.parse keeps the last of two equal keys without a word, so a frozen file could show a person
// one value and hand the gate another. This parser refuses such a file. It then asks JSON.parse for
// a second opinion and refuses when the two disagree, so the only thing trusted beyond JSON.parse
// is the duplicate check itself.
import { stableStringify } from "../util/stable-json.ts";
import { fail, ok, type Result } from "./result.ts";

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const MAX_DEPTH = 64;

class JsonProblem extends Error {}

function lineAndColumn(text: string, offset: number): string {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return `line ${line}, column ${offset - lineStart + 1}`;
}

function parse(text: string): JsonValue {
  let pos = 0;

  const stop = (message: string): never => {
    throw new JsonProblem(`${message} at ${lineAndColumn(text, pos)}`);
  };

  const skipSpace = (): void => {
    for (;;) {
      const c = text.charCodeAt(pos);
      if (c === 32 || c === 9 || c === 10 || c === 13) pos += 1;
      else return;
    }
  };

  const readString = (): string => {
    const start = pos;
    pos += 1;
    for (;;) {
      if (pos >= text.length) return stop("unterminated string");
      const c = text.charCodeAt(pos);
      if (c === 34) break;
      if (c < 32) return stop("control character in a string");
      pos += c === 92 ? 2 : 1;
    }
    pos += 1;
    try {
      // The slice is one string literal by construction; JSON.parse decodes its escapes and rejects bad ones.
      return JSON.parse(text.slice(start, pos)) as string;
    } catch {
      pos = start;
      return stop("bad escape in a string");
    }
  };

  const readValue = (depth: number, path: string): JsonValue => {
    if (depth > MAX_DEPTH) return stop("nesting is too deep");
    skipSpace();
    const c = text[pos];
    if (c === "{") {
      pos += 1;
      // No prototype: a key named "__proto__" must be an ordinary key, not a way to reach Object.prototype.
      const object = Object.create(null) as JsonObject;
      skipSpace();
      if (text[pos] === "}") {
        pos += 1;
        return object;
      }
      for (;;) {
        skipSpace();
        if (text[pos] !== '"') return stop("expected a key in double quotes");
        const keyStart = pos;
        const key = readString();
        if (Object.hasOwn(object, key)) {
          pos = keyStart;
          return stop(`duplicate key ${JSON.stringify(key)} in ${path === "" ? "the top-level object" : path}`);
        }
        skipSpace();
        if (text[pos] !== ":") return stop("expected a colon after a key");
        pos += 1;
        object[key] = readValue(depth + 1, path === "" ? key : `${path}.${key}`);
        skipSpace();
        if (text[pos] === ",") pos += 1;
        else if (text[pos] === "}") {
          pos += 1;
          return object;
        } else return stop("expected a comma or a closing brace");
      }
    }
    if (c === "[") {
      pos += 1;
      const array: JsonValue[] = [];
      skipSpace();
      if (text[pos] === "]") {
        pos += 1;
        return array;
      }
      for (;;) {
        array.push(readValue(depth + 1, `${path}[${array.length}]`));
        skipSpace();
        if (text[pos] === ",") pos += 1;
        else if (text[pos] === "]") {
          pos += 1;
          return array;
        } else return stop("expected a comma or a closing bracket");
      }
    }
    if (c === '"') return readString();
    if (text.startsWith("true", pos)) {
      pos += 4;
      return true;
    }
    if (text.startsWith("false", pos)) {
      pos += 5;
      return false;
    }
    if (text.startsWith("null", pos)) {
      pos += 4;
      return null;
    }
    NUMBER.lastIndex = pos;
    const number = NUMBER.exec(text);
    if (number === null) return stop(pos >= text.length ? "unexpected end of the text" : "unexpected character");
    pos += number[0].length;
    const value = Number(number[0]);
    if (!Number.isFinite(value)) return stop("number out of range");
    return value;
  };

  const value = readValue(0, "");
  skipSpace();
  if (pos < text.length) return stop("unexpected text after the value");
  return value;
}

/** The parsed value, or one problem line. Problem lines carry a line and a column, never a path. */
export function parseStrictJson(text: string): Result<JsonValue> {
  let mine: JsonValue;
  try {
    mine = parse(text);
  } catch (error) {
    if (error instanceof JsonProblem) return fail([`is not strict JSON: ${error.message}`]);
    throw error;
  }
  let theirs: unknown;
  try {
    theirs = JSON.parse(text);
  } catch {
    return fail(["is not strict JSON: JSON.parse rejects it"]);
  }
  if (stableStringify(mine) !== stableStringify(theirs)) return fail(["is not strict JSON: two parsers read it differently"]);
  return ok(mine);
}
