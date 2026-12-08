// The strict reader of connect/table.json: the valid table, and every kind of malformed file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cellsKey, MAX_COLUMNS, MAX_ENUMS, MAX_ROWS, MAX_VALUES, parseTable } from "../../src/connect/table-format.ts";
import { assertClearLines } from "../component/helpers.ts";
import { bellTable, bellTableJson, damaged } from "./helpers.ts";

const F = "connect/table.json";

/** The problems of a damaged bell table. A damaged table must never be accepted. */
function problemsOf(change: (table: any) => void): string[] {
  const parsed = parseTable(damaged(change));
  assert.equal(parsed.ok, false, "a damaged table was accepted");
  const problems = parsed.ok ? [] : parsed.problems;
  assertClearLines(problems);
  for (const problem of problems) assert.ok(problem.startsWith(F), problem);
  return problems;
}

test("the valid table reads back as written, in the order written", () => {
  const parsed = parseTable(bellTableJson());
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.value, bellTable());
});

test("the result is frozen all the way down", () => {
  const parsed = parseTable(bellTableJson());
  assert.ok(parsed.ok);
  const table = parsed.value;
  const first = table.rows[0];
  assert.ok(first !== undefined);
  for (const part of [table, table.enums, table.enums[0], table.enums[0]?.values, table.inputs, table.inputs[0], table.outputs, table.rows, first, first.input, first.output, table.fallback]) {
    assert.ok(Object.isFrozen(part));
  }
});

test("fallback may be null, and then the table has none", () => {
  const parsed = parseTable(damaged((table) => (table.fallback = null)));
  assert.ok(parsed.ok);
  assert.equal(parsed.value.fallback, null);
});

test("malformed: not JSON, not an object, a key written twice", () => {
  for (const [text, expected] of [
    ["", `${F} is not strict JSON: unexpected end of the text at line 1, column 1`],
    ["{ table: 1 }", `${F} is not strict JSON: expected a key in double quotes at line 1, column 3`],
    ["[]", `${F}: the file must be an object, found []`],
    ["null", `${F}: the file must be an object, found null`],
    [bellTableJson().replace('"table": 1,', '"table": 1, "table": 1,'), `${F} is not strict JSON: duplicate key "table" in the top-level object at line 2, column 15`],
    [`${String.fromCharCode(0xfeff)}${bellTableJson()}`, `${F} is not strict JSON: unexpected character at line 1, column 1`],
  ] as const) {
    const parsed = parseTable(text);
    assert.deepEqual(parsed, { ok: false, problems: [expected] });
  }
});

test("malformed: an unknown key, a missing key, a wrong version", () => {
  assert.deepEqual(problemsOf((table) => (table.comment = "x")), [`${F}: comment is an unknown key`]);
  assert.deepEqual(problemsOf((table) => delete table.fallback), [`${F}: fallback is missing`]);
  assert.deepEqual(problemsOf((table) => delete table.table), [`${F}: table is missing`]);
  assert.deepEqual(problemsOf((table) => (table.table = 2)), [`${F}: table must be 1 (the version of this format), found 2`]);
  assert.deepEqual(problemsOf((table) => (table.table = "1")), [`${F}: table must be 1 (the version of this format), found "1"`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].note = "x")), [`${F}: rows[0].note is an unknown key`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].doc = "x")), [`${F}: enums[0].doc is an unknown key`]);
  assert.deepEqual(problemsOf((table) => (table.inputs[0].default = "press")), [`${F}: inputs[0].default is an unknown key`]);
});

test("malformed: enums", () => {
  assert.deepEqual(problemsOf((table) => (table.enums = {})), [`${F}: enums must be a list, found {}`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0] = "Call")), [`${F}: enums[0] must be an object, found "Call"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].name = "call")), [`${F}: enums[0].name must start with a capital letter and hold at most 64 letters and digits, found "call"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].name = "My_Call")), [`${F}: enums[0].name must start with a capital letter and hold at most 64 letters and digits, found "My_Call"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = [])), [`${F}: enums[0].values must list at least one value`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = "press")), [`${F}: enums[0].values must be a list, found "press"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", 2])), [`${F}: enums[0].values[1] must be a string, found 2`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", "Noise"])), [`${F}: enums[0].values[1] must start with a small letter and hold at most 64 letters and digits, found "Noise"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", "noise", "press"])), [`${F}: an enum value is used more than once: enums[0].values[0] "press", enums[0].values[2] "press"`]);
  assert.deepEqual(problemsOf((table) => table.enums.push({ name: "Call", values: ["other"] })), [`${F}: an enum name is used more than once: enums[0].name "Call", enums[2].name "Call"`]);
  // A column whose enum is gone is a problem of its own.
  assert.deepEqual(problemsOf((table) => table.enums.pop()), [`${F}: outputs[0].type must be "bool", "nat" or the name of an enum listed in enums, found "Response"`]);
  assert.deepEqual(problemsOf((table) => table.enums.push({ name: "Spare", values: ["one"] })), [`${F}: enums[2] (Spare) is the type of no column`]);
});

test("malformed: a name Lean, the generator or the scan cannot take", () => {
  assert.deepEqual(problemsOf((table) => (table.enums[0].name = "Row")), [`${F}: enums[0].name may not be "Row": the generated Table.lean uses that name for something else, found "Row"`]);
  for (const name of ["Input", "Output", "Bool", "Nat", "List", "DecidableEq", "Type", "Prop", "Sort"]) {
    assert.match(problemsOf((table) => (table.enums[0].name = name))[0] ?? "", /^connect\/table\.json: enums\[0\]\.name may not be /, name);
  }
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", "end"])), [`${F}: enums[0].values[1] may not be "end": it is a reserved word of Lean, found "end"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", "rec"])), [`${F}: enums[0].values[1] may not be "rec": Lean declares that name itself for every type, found "rec"`]);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = ["press", "stop"])), [`${F}: enums[0].values[1] may not be "stop": the scan refuses that word in every Lean file, found "stop"`]);
  assert.deepEqual(problemsOf((table) => (table.outputs[2].name = "mk")), [`${F}: outputs[2].name may not be "mk": Lean declares that name itself for every type, found "mk"`]);
  assert.deepEqual(problemsOf((table) => (table.inputs[1].name = "if")), [`${F}: inputs[1].name may not be "if": it is a reserved word of Lean, found "if"`]);
  // Nothing that is not a plain ASCII identifier reaches the Lean text.
  for (const name of ["", "a b", "a.b", "a-b", "a_b", "a'", "é", "x\ny", "x := 1 }", "«x»", "a".repeat(65)]) {
    assert.equal(problemsOf((table) => (table.inputs[1].name = name)).length > 0, true, JSON.stringify(name));
    assert.equal(problemsOf((table) => (table.enums[0].values = [name])).length > 0, true, JSON.stringify(name));
  }
});

test("malformed: columns", () => {
  assert.deepEqual(problemsOf((table) => (table.inputs = [])), [`${F}: inputs must list at least one column`]);
  assert.deepEqual(problemsOf((table) => (table.outputs = [])), [`${F}: outputs must list at least one column`]);
  assert.deepEqual(problemsOf((table) => (table.outputs = "response")), [`${F}: outputs must be a list, found "response"`]);
  assert.deepEqual(problemsOf((table) => (table.inputs[1].type = "boolean")), [`${F}: inputs[1].type must be "bool", "nat" or the name of an enum listed in enums, found "boolean"`]);
  assert.deepEqual(problemsOf((table) => (table.inputs[1].type = "Bool")), [`${F}: inputs[1].type must be "bool", "nat" or the name of an enum listed in enums, found "Bool"`]);
  assert.deepEqual(problemsOf((table) => (table.inputs[1].type = 1)), [`${F}: inputs[1].type must be a string, found 1`]);
  assert.deepEqual(problemsOf((table) => delete table.inputs[1].type), [`${F}: inputs[1].type is missing`]);
  const renamed = problemsOf((table) => {
    table.outputs[1].name = "rung";
    for (const cells of [...table.rows.map((row: any) => row.output), table.fallback]) {
      cells.rung = cells.rungAfter;
      delete cells.rungAfter;
    }
  });
  assert.deepEqual(renamed, [`${F}: a column name is used more than once: inputs[1].name "rung", outputs[1].name "rung"`]);
});

test("malformed: rows", () => {
  assert.deepEqual(problemsOf((table) => (table.rows = [])), [`${F}: rows must list at least one row`]);
  assert.deepEqual(problemsOf((table) => (table.rows = {})), [`${F}: rows must be a list, found {}`]);
  assert.deepEqual(problemsOf((table) => (table.rows[1] = ["press", true])), [`${F}: rows[1] must be an object, found ["press",true]`]);
  assert.deepEqual(problemsOf((table) => delete table.rows[0].output), [`${F}: rows[0].output is missing`]);
  assert.deepEqual(problemsOf((table) => delete table.rows[0].input.rung), [`${F}: rows[0].input.rung is missing`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.extra = 1)), [`${F}: rows[0].input.extra is an unknown key`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.rings = 1)), [`${F}: rows[0].input.rings is an unknown key`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input = null)), [`${F}: rows[0].input must be an object, found null`]);
});

test("malformed: a value that is not of its column's type", () => {
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.call = "pres")), [`${F}: rows[0].input.call must be one of the values of Call (press, noise), found "pres"`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.call = "ring")), [`${F}: rows[0].input.call must be one of the values of Call (press, noise), found "ring"`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.call = 0)), [`${F}: rows[0].input.call must be one of the values of Call (press, noise), found 0`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.rung = "false")), [`${F}: rows[0].input.rung must be true or false (a bool column), found "false"`]);
  assert.deepEqual(problemsOf((table) => (table.rows[0].input.rung = 0)), [`${F}: rows[0].input.rung must be true or false (a bool column), found 0`]);
  for (const bad of [-1, 1.5, "1", true, null, 2 ** 53]) {
    assert.deepEqual(problemsOf((table) => (table.rows[2].output.rings = bad)), [`${F}: rows[2].output.rings must be a whole number from 0 to 9007199254740991 (a nat column), found ${JSON.stringify(bad)}`]);
  }
});

test("malformed: two rows for one input", () => {
  assert.deepEqual(problemsOf((table) => (table.rows[2].input = { rung: false, call: "press" })), [`${F}: rows[2].input repeats rows[0].input (each input has one row, so no reader has to choose between two)`]);
});

test("malformed: fallback", () => {
  assert.deepEqual(problemsOf((table) => (table.fallback = "silent")), [`${F}: fallback (the outcome when no row matches, or null) must be an object, found "silent"`]);
  assert.deepEqual(problemsOf((table) => delete table.fallback.rings), [`${F}: fallback.rings is missing`]);
  assert.deepEqual(problemsOf((table) => (table.fallback.call = "press")), [`${F}: fallback.call is an unknown key`]);
  assert.deepEqual(problemsOf((table) => (table.fallback.response = "loud")), [`${F}: fallback.response must be one of the values of Response (ring, silent), found "loud"`]);
});

test("malformed: more than the limits", () => {
  const rows = Array.from({ length: MAX_ROWS + 1 }, (_, index) => ({ input: { call: "press", rung: false }, output: { response: "ring", rungAfter: true, rings: index } }));
  assert.deepEqual(problemsOf((table) => (table.rows = rows)), [`${F}: rows holds ${MAX_ROWS + 1} entries, and the limit is ${MAX_ROWS}`]);
  const columns = Array.from({ length: MAX_COLUMNS + 1 }, (_, index) => ({ name: `c${index}`, type: "bool" }));
  assert.deepEqual(problemsOf((table) => (table.inputs = columns))[0], `${F}: inputs holds ${MAX_COLUMNS + 1} entries, and the limit is ${MAX_COLUMNS}`);
  assert.deepEqual(problemsOf((table) => (table.outputs = columns))[0], `${F}: outputs holds ${MAX_COLUMNS + 1} entries, and the limit is ${MAX_COLUMNS}`);
  const enums = Array.from({ length: MAX_ENUMS + 1 }, (_, index) => ({ name: `E${index}`, values: ["a"] }));
  assert.deepEqual(problemsOf((table) => (table.enums = enums))[0], `${F}: enums holds ${MAX_ENUMS + 1} entries, and the limit is ${MAX_ENUMS}`);
  const values = Array.from({ length: MAX_VALUES + 1 }, (_, index) => `v${index}`);
  assert.deepEqual(problemsOf((table) => (table.enums[0].values = values))[0], `${F}: enums[0].values holds ${MAX_VALUES + 1} entries, and the limit is ${MAX_VALUES}`);
  assert.deepEqual([MAX_ENUMS, MAX_VALUES, MAX_COLUMNS, MAX_ROWS], [32, 128, 16, 1024]);
});

test("every problem of a file is reported, not only the first", () => {
  const problems = problemsOf((table) => {
    table.table = 3;
    table.rows[0].input.rung = "no";
    table.rows[1].output.response = "loud";
    table.fallback.rings = -1;
  });
  assert.equal(problems.length, 4);
});

test("numbers written another way are the same table; a number is never read as text", () => {
  const plain = parseTable(bellTableJson());
  const other = parseTable(bellTableJson().replace('"rings": 1', '"rings": 1.0').replaceAll('"rings": 0', '"rings": -0'));
  assert.ok(plain.ok && other.ok);
  assert.deepEqual(other.value, plain.value);
  assert.equal(Object.is(other.value.rows[1]?.output["rings"], 0), true);
});

test("the label of the problem lines can be changed, and nothing else changes", () => {
  assert.deepEqual(parseTable("[]", "table"), { ok: false, problems: ["table: the file must be an object, found []"] });
});

test("cellsKey: equal cells give equal keys whatever the key order, different cells different keys", () => {
  const columns = [
    { name: "call", type: "Call" },
    { name: "rung", type: "bool" },
  ];
  assert.equal(cellsKey(columns, { call: "press", rung: false }), cellsKey(columns, { rung: false, call: "press" }));
  assert.notEqual(cellsKey(columns, { call: "press", rung: false }), cellsKey(columns, { call: "press", rung: true }));
  assert.notEqual(cellsKey(columns, { call: "false", rung: false }), cellsKey(columns, { call: "press", rung: false }));
});
