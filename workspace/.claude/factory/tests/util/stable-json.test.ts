import { test } from "node:test";
import assert from "node:assert/strict";
import { stableStringify } from "../../src/util/stable-json.ts";

test("JSON.stringify depends on insertion order and hoists integer-like keys", () => {
  assert.equal(JSON.stringify({ b: 1, a: 2, "10": 3, "2": 4 }), '{"2":4,"10":3,"b":1,"a":2}');
  assert.notEqual(JSON.stringify({ a: 1, b: 2 }), JSON.stringify({ b: 2, a: 1 }));
});

test("stableStringify is independent of insertion order, at every depth", () => {
  const x = { b: [{ z: 1, y: 2 }], a: { "10": 1, "2": 2 } };
  const y = { a: { "2": 2, "10": 1 }, b: [{ y: 2, z: 1 }] };
  assert.equal(stableStringify(x), '{"a":{"10":1,"2":2},"b":[{"y":2,"z":1}]}');
  assert.equal(stableStringify(x), stableStringify(y));
});

test("stableStringify keeps array order and parses back to the same data", () => {
  const v = { states: [[2, 1], [1, 2]], ok: true, name: "a\"b\n" };
  assert.deepEqual(JSON.parse(stableStringify(v)), v);
  assert.equal(stableStringify([3, 1, 2]), "[3,1,2]");
});

test("stableStringify rejects what JSON would silently change", () => {
  assert.throws(() => stableStringify(NaN), TypeError);
  assert.throws(() => stableStringify({ a: undefined }), TypeError);
  assert.throws(() => stableStringify(10n), TypeError);
});
