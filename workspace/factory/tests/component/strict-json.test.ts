import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStrictJson } from "../../src/component/strict-json.ts";
import { stableStringify } from "../../src/util/stable-json.ts";

const VALID = [
  "null",
  "true",
  " false ",
  "0",
  "-0",
  "12.5e-3",
  "1E2",
  '""',
  '"a\\n\\t\\"\\\\\\/\\u00e9\\ud83d\\ude00"',
  "[]",
  "[1, [2, [3]], {}]",
  "{}",
  '{"a": 1, "b": {"c": [true, false, null]}, "d": "x"}',
  '{\n\t"factory": 1,\r\n "goals": [ { "id": 1 } ]\n}\n',
  '{"__proto__": {"polluted": true}, "constructor": 1, "toString": 2}',
  '{"a": {"a": {"a": 1}}}',
];

test("on valid JSON without repeated keys it reads exactly what JSON.parse reads", () => {
  for (const text of VALID) {
    const result = parseStrictJson(text);
    assert.equal(result.ok, true, text);
    if (result.ok) assert.equal(stableStringify(result.value), stableStringify(JSON.parse(text)), text);
  }
});

test("a key named twice is refused, at the top and deeper down", () => {
  const top = parseStrictJson('{"requireWrongVersionPerGoal": true, "x": 1, "requireWrongVersionPerGoal": false}');
  assert.deepEqual(top, { ok: false, problems: ['is not strict JSON: duplicate key "requireWrongVersionPerGoal" in the top-level object at line 1, column 46'] });
  const nested = parseStrictJson('{"goals": [{"id": 1, "id": 2}]}');
  assert.equal(nested.ok, false);
  if (!nested.ok) assert.match(nested.problems[0] ?? "", /duplicate key "id" in goals\[0\]/);
  // The planted wrong input: JSON.parse takes the second value and says nothing.
  assert.equal((JSON.parse('{"a": 1, "a": 2}') as { a: number }).a, 2);
});

test("two keys that differ only in how they are escaped are still the same key", () => {
  assert.equal(parseStrictJson('{"a": 1, "\\u0061": 2}').ok, false);
});

test("everything JSON.parse refuses is refused", () => {
  const invalid = ["", " ", "{", "[1,]", '{"a":1,}', "{'a': 1}", '{"a" 1}', "[1 2]", "01", "1.", ".5", "+1", "NaN", "Infinity", "undefined", '"a', '"\\x41"', '"\t"', "// c\n1", "1 2", "{} {}", "tru", `${String.fromCharCode(0xfeff)}{}`, "1e999"];
  for (const text of invalid) {
    assert.equal(parseStrictJson(text).ok, false, JSON.stringify(text));
  }
});

test('a "__proto__" key is an ordinary key and changes no prototype', () => {
  const result = parseStrictJson('{"__proto__": {"polluted": true}}');
  assert.equal(result.ok, true);
  assert.equal(({} as Record<string, unknown>)["polluted"], undefined);
  if (result.ok) assert.deepEqual(Object.keys(result.value as object), ["__proto__"]);
});

test("nesting deeper than the limit is refused instead of overflowing the stack", () => {
  assert.equal(parseStrictJson(`${"[".repeat(60)}${"]".repeat(60)}`).ok, true);
  assert.equal(parseStrictJson(`${"[".repeat(100000)}${"]".repeat(100000)}`).ok, false);
});

test("a problem is one line with a line and a column", () => {
  const result = parseStrictJson('{\n  "a": 1,\n  "b": ?\n}');
  assert.deepEqual(result, { ok: false, problems: ["is not strict JSON: unexpected character at line 3, column 8"] });
});
