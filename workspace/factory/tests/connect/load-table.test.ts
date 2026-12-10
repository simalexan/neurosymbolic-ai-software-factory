// The loader for production code: the same file, the same reader, and a lookup that never guesses.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadTable, lookupRow, TableError } from "../../src/connect/load-table.ts";
import { parseTable } from "../../src/connect/table-format.ts";
import { withTempDir } from "../component/helpers.ts";
import { bellTableJson, damaged } from "./helpers.ts";

function withTableFile<T>(json: string | Uint8Array, body: (path: string) => T): T {
  return withTempDir((dir) => {
    const path = join(dir, "table.json");
    writeFileSync(path, json);
    return body(path);
  });
}

test("loadTable gives exactly what the strict reader gives for the same bytes", () => {
  withTableFile(bellTableJson(), (path) => {
    const parsed = parseTable(bellTableJson());
    assert.ok(parsed.ok);
    assert.deepEqual(loadTable(path), parsed.value);
    assert.ok(Object.isFrozen(loadTable(path)));
  });
});

test("loadTable throws on every file the strict reader refuses, with every problem in the message", () => {
  const broken = damaged((table) => ((table.rows[0].input.call = "pres"), (table.fallback.rings = -1)));
  withTableFile(broken, (path) => {
    assert.throws(
      () => loadTable(path),
      (error) => {
        assert.ok(error instanceof TableError);
        assert.deepEqual(error.problems, [
          'table: rows[0].input.call must be one of the values of Call (press, noise), found "pres"',
          "table: fallback.rings must be a whole number from 0 to 9007199254740991 (a nat column), found -1",
        ]);
        assert.equal(error.message.split("\n").length, 3);
        assert.equal(error.message.includes(path), false);
        return true;
      },
    );
  });
  withTableFile(Uint8Array.from([0xff, 0xfe]), (path) => assert.throws(() => loadTable(path), TableError));
  withTempDir((dir) => assert.throws(() => loadTable(join(dir, "absent.json")), TableError));
});

test("lookupRow returns the output of the one row with that input", () => {
  withTableFile(bellTableJson(), (path) => {
    const table = loadTable(path);
    assert.deepEqual(lookupRow(table, { call: "press", rung: false }), { response: "ring", rungAfter: true, rings: 1 });
    assert.deepEqual(lookupRow(table, { rung: true, call: "noise" }), { response: "silent", rungAfter: true, rings: 0 });
  });
});

test("lookupRow returns the fallback when no row matches, and null when the table has none", () => {
  withTableFile(bellTableJson(), (path) => {
    assert.deepEqual(lookupRow(loadTable(path), { call: "noise", rung: false }), { response: "silent", rungAfter: false, rings: 0 });
  });
  withTableFile(damaged((table) => (table.fallback = null)), (path) => {
    assert.equal(lookupRow(loadTable(path), { call: "noise", rung: false }), null);
  });
});

test("lookupRow throws on an input that does not fit the columns, instead of falling back", () => {
  withTableFile(bellTableJson(), (path) => {
    const table = loadTable(path);
    const problemsOf = (input: Record<string, boolean | number | string>): readonly string[] => {
      try {
        lookupRow(table, input);
      } catch (error) {
        assert.ok(error instanceof TableError);
        return error.problems;
      }
      return assert.fail("lookupRow accepted an input that does not fit");
    };
    assert.deepEqual(problemsOf({ call: "press" }), ["rung is missing"]);
    assert.deepEqual(problemsOf({ call: "pres", rung: false }), ["call is not a value of type Call"]);
    assert.deepEqual(problemsOf({ call: "ring", rung: false }), ["call is not a value of type Call"]);
    assert.deepEqual(problemsOf({ call: "press", rung: "false" }), ["rung is not a value of type bool"]);
    assert.deepEqual(problemsOf({ call: "press", rung: false, response: "ring" }), ["response is not an input column"]);
    assert.deepEqual(problemsOf({}), ["call is missing", "rung is missing"]);
    // A property every object inherits is not a column value.
    assert.deepEqual(problemsOf(Object.create({ call: "press", rung: false }) as Record<string, string>), ["call is missing", "rung is missing"]);
  });
});

test("lookupRow on a nat input column compares numbers, not their spelling", () => {
  const json = JSON.stringify({
    table: 1,
    enums: [],
    inputs: [{ name: "attempts", type: "nat" }],
    outputs: [{ name: "retry", type: "bool" }],
    rows: [
      { input: { attempts: 0 }, output: { retry: true } },
      { input: { attempts: 3 }, output: { retry: false } },
    ],
    fallback: null,
  });
  withTableFile(json, (path) => {
    const table = loadTable(path);
    assert.deepEqual(lookupRow(table, { attempts: -0 }), { retry: true });
    assert.deepEqual(lookupRow(table, { attempts: 3.0 }), { retry: false });
    assert.equal(lookupRow(table, { attempts: 4 }), null);
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) assert.throws(() => lookupRow(table, { attempts: bad }), TableError);
  });
});
