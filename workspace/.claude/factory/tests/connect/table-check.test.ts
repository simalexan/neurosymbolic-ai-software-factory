// The generator of Table.lean and the `table` check that compares its output with the file.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkTable, checkTableBytes } from "../../src/connect/table-check.ts";
import { parseTable, type Table } from "../../src/connect/table-format.ts";
import { renderTableLean } from "../../src/connect/table-lean.ts";
import { withTempDir, writeFiles } from "../component/helpers.ts";
import { BELL_TABLE_LEAN, bellTableJson, damaged } from "./helpers.ts";

function bytes(text: string): Uint8Array {
  return Buffer.from(text, "utf8");
}

function table(json: string = bellTableJson()): Table {
  const parsed = parseTable(json);
  assert.ok(parsed.ok);
  return parsed.value;
}

test("the generated text is exactly the expected file, byte for byte", () => {
  assert.equal(renderTableLean(table()), BELL_TABLE_LEAN);
});

test("the generated text has no logic: no import, theorem, function or attribute, and one option that raises a limit", () => {
  const text = renderTableLean(table());
  const code = text
    .split("\n")
    .filter((line) => !line.startsWith("--"))
    .join("\n");
  assert.deepEqual(code.split("\n").filter((line) => line.includes("set_option")), ["set_option maxRecDepth 1000000 in"]);
  for (const word of ["import", "theorem", "fun", "=>", "@[", "instance", "open", "macro", "by", "match", "if"]) {
    assert.equal(new RegExp(`(^|[^A-Za-z])${word.replace(/[[\]]/g, "\\$&")}([^A-Za-z]|$)`, "m").test(code), false, word);
  }
  assert.equal(text.endsWith("end Table\n"), true);
  assert.equal(text.includes("\r"), false);
  assert.equal(/[^\x20-\x7e\n]/.test(text), false);
});

test("without a fallback no fallback is declared; a nat value is written as a plain number", () => {
  const text = renderTableLean(table(damaged((value) => ((value.fallback = null), (value.rows[0].output.rings = 9007199254740991)))));
  assert.equal(text.includes("fallback"), false);
  assert.match(text, /rings := 9007199254740991 \}/);
});

test("the same table gives the same bytes, and the order of keys inside a row does not matter", () => {
  const reordered = damaged((value) => {
    value.rows = value.rows.map((row: any) => ({ output: { rings: row.output.rings, rungAfter: row.output.rungAfter, response: row.output.response }, input: { rung: row.input.rung, call: row.input.call } }));
  });
  assert.equal(renderTableLean(table(reordered)), BELL_TABLE_LEAN);
  assert.equal(renderTableLean(table()), renderTableLean(table()));
});

test("a table that did not come from the reader is refused, not turned into Lean text", () => {
  const row = { input: { call: "press", rung: false }, output: { response: "ring", rungAfter: true, rings: 1 } };
  const forgeries: unknown[] = [
    { ...table(), rows: [{ ...row, input: { call: "press := sorry", rung: false } }] },
    { ...table(), rows: [{ ...row, input: { call: "press", rung: "false" } }] },
    { ...table(), enums: [{ name: "Call", values: ["press", "noise }\ntheorem x : False := sorry"] }, table().enums[1]] },
    { ...table(), inputs: [{ name: "call : Nat\n  extra", type: "Call" }, { name: "rung", type: "bool" }] },
    { ...table(), fallback: { response: "silent", rungAfter: false, rings: 0.5 } },
    { ...table(), rows: [] },
  ];
  for (const forged of forgeries) {
    assert.throws(
      () => renderTableLean(forged as Table),
      (error) => error instanceof TypeError && error.message.startsWith("not a valid table: connect/table.json"),
    );
  }
});

test("check: passes when Table.lean is the generated text, and when the component has no table", () => {
  const ok = checkTableBytes(bytes(bellTableJson()), bytes(BELL_TABLE_LEAN));
  assert.equal(ok.ok, true);
  assert.equal(ok.detail, "Table.lean is the text connect/table.json generates (3 rows, 2 input columns, 3 output columns, a fallback)");
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.table?.rows.length, 3);
  assert.deepEqual(checkTableBytes(null, null), { ok: true, detail: "no table (neither connect/table.json nor Table.lean exists)", problems: [], table: null });
});

test("check: fails on one changed byte, a missing final newline, a carriage return, an extra line", () => {
  const json = bytes(bellTableJson());
  for (const [what, text] of [
    ["one byte", BELL_TABLE_LEAN.replace("rings := 1", "rings := 2")],
    ["no final newline", BELL_TABLE_LEAN.slice(0, -1)],
    ["carriage returns", BELL_TABLE_LEAN.replaceAll("\n", "\r\n")],
    ["an added theorem", `${BELL_TABLE_LEAN}\ntheorem Table.cheat : 1 = 1 := rfl\n`],
    ["an added import", `import Impl\n${BELL_TABLE_LEAN}`],
    ["a byte-order mark", `${String.fromCharCode(0xfeff)}${BELL_TABLE_LEAN}`],
    ["empty", ""],
  ] as const) {
    const check = checkTableBytes(json, bytes(text));
    assert.equal(check.ok, false, what);
    assert.match(check.problems[0] ?? "", /^Table\.lean is not the text connect\/table\.json generates \(first difference at line [0-9]+\): run connect\.ts table for this component$/, what);
    assert.notEqual(check.table, null, what);
  }
  const changed = checkTableBytes(json, bytes(BELL_TABLE_LEAN.replace("rings := 1", "rings := 2")));
  assert.deepEqual(changed.problems, ["Table.lean is not the text connect/table.json generates (first difference at line 34): run connect.ts table for this component"]);
  const notText = checkTableBytes(json, Uint8Array.from([0xff, 0xfe]));
  assert.deepEqual(notText.problems, ["Table.lean is not the text connect/table.json generates (it is not valid UTF-8): run connect.ts table for this component"]);
});

test("check: fails when the table changed and Table.lean did not", () => {
  const check = checkTableBytes(bytes(damaged((value) => (value.rows[0].output.response = "silent"))), bytes(BELL_TABLE_LEAN));
  assert.equal(check.ok, false);
});

test("check: fails when one of the two files is missing or the table is not valid", () => {
  assert.deepEqual(checkTableBytes(bytes(bellTableJson()), null).problems, ["Table.lean is missing: run connect.ts table for this component"]);
  assert.deepEqual(checkTableBytes(null, bytes(BELL_TABLE_LEAN)).problems, ["Table.lean exists but connect/table.json does not: a generated file without its source (restore the JSON or delete Table.lean)"]);
  const invalid = checkTableBytes(bytes(damaged((value) => ((value.table = 2), (value.rows = [])))), bytes(BELL_TABLE_LEAN));
  assert.equal(invalid.ok, false);
  assert.equal(invalid.table, null);
  assert.equal(invalid.detail, "2 problems; first: connect/table.json: table must be 1 (the version of this format), found 2");
  assert.deepEqual(checkTableBytes(Uint8Array.from([0x7b, 0xff]), null).problems, ["connect/table.json is not valid UTF-8"]);
});

test("checkTable reads the two files of a component folder and follows no symlink", () => {
  withTempDir((dir) => {
    assert.equal(checkTable(dir).ok, true);
    writeFiles(dir, { "connect/table.json": bellTableJson() });
    assert.deepEqual(checkTable(dir).problems, ["Table.lean is missing: run connect.ts table for this component"]);
    writeFiles(dir, { "Table.lean": BELL_TABLE_LEAN });
    assert.equal(checkTable(dir).ok, true);
    assert.equal(checkTable(dir).detail.includes(dir), false);
  });
  withTempDir((dir) => {
    writeFiles(dir, { "connect/table.json": bellTableJson(), "elsewhere.lean": BELL_TABLE_LEAN });
    symlinkSync(join(dir, "elsewhere.lean"), join(dir, "Table.lean"));
    assert.deepEqual(checkTable(dir).problems, ["Table.lean is a symlink"]);
  });
  withTempDir((dir) => {
    // A connect folder that is a link: the table would be read from somewhere else.
    writeFiles(dir, { "elsewhere/table.json": bellTableJson(), "Table.lean": BELL_TABLE_LEAN });
    symlinkSync(join(dir, "elsewhere"), join(dir, "connect"));
    assert.deepEqual(checkTable(dir).problems, ["connect is a symlink"]);
  });
  withTempDir((dir) => {
    mkdirSync(join(dir, "connect", "table.json"), { recursive: true });
    writeFileSync(join(dir, "Table.lean"), BELL_TABLE_LEAN);
    assert.deepEqual(checkTable(dir).problems, ["connect/table.json is not a regular file"]);
  });
});
