// Runs Lean on what the table generator writes. Each test builds in a fresh temp tree with the
// hermetic recipe of tests/lean/component/hermetic.ts; Lake never runs inside the workspace.
//
// What is shown: a generated Table.lean compiles on the pinned toolchain; a Lean file that imports
// it can settle a property of every row with `by decide`; that proof really reads the rows (a
// table with one wrong row makes the same proof fail); and the lookup the production loader does
// gives, for every input of the test table, the output Lean computes from the same rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderLakefile } from "../../../src/component/lakefile.ts";
import { lookupRow } from "../../../src/connect/load-table.ts";
import { MAX_COLUMNS, MAX_ENUMS, MAX_ROWS, MAX_VALUES, parseTable, type Table, type TableCells, type TableColumn } from "../../../src/connect/table-format.ts";
import { renderTableLean } from "../../../src/connect/table-lean.ts";
import { bellTableJson, damaged } from "../../connect/helpers.ts";
import { compiledModules, exitStatus, lakeBuild, output, withTree, write } from "../component/hermetic.ts";

function table(json: string): Table {
  const parsed = parseTable(json);
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
  return parsed.value;
}

/** The handler a writer would build from the table, and three properties of every row, each settled by `by decide`. */
const IMPL = `import Table

namespace Impl

def respond (i : Table.Input) : Table.Output :=
  ((Table.rows.find? (fun r => r.input = i)).map (·.output)).getD Table.fallback

theorem rings_only_on_first_press :
    ∀ r ∈ Table.rows, r.output.response = .ring → r.input.call = .press ∧ r.input.rung = false := by decide

theorem rung_stays_rung : ∀ r ∈ Table.rows, r.input.rung = true → r.output.rungAfter = true := by decide

theorem one_row_per_input : (Table.rows.map (·.input)).Nodup := by decide

end Impl
`;

function leanRecord(columns: readonly TableColumn[], cells: TableCells): string {
  const value = (column: TableColumn): string => (column.type === "bool" || column.type === "nat" ? String(cells[column.name]) : `.${String(cells[column.name])}`);
  return `{ ${columns.map((column) => `${column.name} := ${value(column)}`).join(", ")} }`;
}

/** One theorem per input of the bell table: Lean's lookup gives what the production loader's lookup gives. */
function agreement(bell: Table): string {
  const lines = ["import Impl", "", "namespace Agree", ""];
  let count = 0;
  for (const call of ["press", "noise"]) {
    for (const rung of [false, true]) {
      const input = { call, rung };
      const expected = lookupRow(bell, input);
      assert.ok(expected !== null);
      count += 1;
      lines.push(`theorem case${count} : Impl.respond ${leanRecord(bell.inputs, input)} = ${leanRecord(bell.outputs, expected)} := by decide`);
    }
  }
  lines.push("", "end Agree", "");
  return lines.join("\n");
}

test("a generated Table.lean compiles, by decide settles properties of every row, and Lean's lookup agrees with the loader's on every input", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    const bell = table(bellTableJson());
    const agree = agreement(bell);
    // One input has no row, so the agreement covers the fallback too.
    assert.match(agree, /respond \{ call := \.noise, rung := false \} = \{ response := \.silent, rungAfter := false, rings := 0 \}/);
    write(dir, { "Table.lean": renderTableLean(bell), "Impl.lean": IMPL, "Proofs.lean": agree, "lakefile.toml": renderLakefile("demo", ["Table", "Impl", "Proofs"]) });

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), ["Impl", "Proofs", "Table"]);
  });
});

test("the planted wrong row: the same proofs fail on a table where noise rings the bell", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    const wrong = table(damaged((value) => (value.rows[2].output.response = "ring")));
    write(dir, { "Table.lean": renderTableLean(wrong), "Impl.lean": IMPL, "lakefile.toml": renderLakefile("demo", ["Table", "Impl"]) });

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 1, output(build));
    // Lean says which statement is false: the one about every row that rings.
    assert.match(output(build), /error: Impl\.lean:9:[0-9]+: Tactic `decide` proved that the proposition\n[^]*r\.output\.response = Table\.Response\.ring[^]*\nis false/);
    // The table itself is fine; only the property is false of it.
    assert.deepEqual(compiledModules(dir), ["Table"]);
  });
});

test("the planted wrong lookup: an expected output that differs from the loader's does not prove", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    const bell = table(bellTableJson());
    const wrong = agreement(bell).replace("rungAfter := false, rings := 0 } := by decide", "rungAfter := true, rings := 0 } := by decide");
    assert.notEqual(wrong, agreement(bell));
    write(dir, { "Table.lean": renderTableLean(bell), "Impl.lean": IMPL, "Proofs.lean": wrong, "lakefile.toml": renderLakefile("demo", ["Table", "Impl", "Proofs"]) });

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 1, output(build));
    assert.match(output(build), /error: Proofs\.lean:/);
  });
});

test("the edges of the format compile: names close to Lean's own, one-value enums, a shared enum, the largest number, no fallback", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    const edge = table(
      JSON.stringify({
        table: 1,
        enums: [
          { name: "Option", values: ["none", "some", "default", "type", "value", "true", "false", "id"] },
          { name: "State", values: ["idle", "busy", "done"] },
          { name: "Only", values: ["one"] },
        ],
        inputs: [
          { name: "state", type: "State" },
          { name: "input", type: "Option" },
          { name: "output", type: "bool" },
          { name: "rows", type: "nat" },
        ],
        outputs: [
          { name: "next", type: "State" },
          { name: "fallback", type: "Only" },
          { name: "toString", type: "nat" },
        ],
        rows: [
          { input: { state: "idle", input: "true", output: true, rows: 0 }, output: { next: "busy", fallback: "one", toString: 9007199254740991 } },
          { input: { state: "busy", input: "default", output: false, rows: 7 }, output: { next: "done", fallback: "one", toString: 0 } },
        ],
        fallback: null,
      }),
    );
    const check = [
      "import Table",
      "theorem Impl.moves_on : ∀ r ∈ Table.rows, r.output.next ≠ r.input.state := by decide",
      "theorem Impl.largest : ∃ r ∈ Table.rows, r.output.toString = 9007199254740991 := by decide",
      "",
    ].join("\n");
    write(dir, { "Table.lean": renderTableLean(edge), "Impl.lean": check, "lakefile.toml": renderLakefile("demo", ["Table", "Impl"]) });

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), ["Impl", "Table"]);
  });
});

/** The most rows and the most columns the format allows, every cell a number, and no number used twice. */
function mostNumbers(): Table {
  const columns = (side: string): TableColumn[] => Array.from({ length: MAX_COLUMNS }, (_, c) => ({ name: `${side}${c}`, type: "nat" }));
  let next = 100_000;
  const cells = (side: readonly TableColumn[]): Record<string, number> => Object.fromEntries(side.map((column) => [column.name, (next += 7)]));
  const inputs = columns("i");
  const outputs = columns("o");
  const rows = Array.from({ length: MAX_ROWS }, () => ({ input: cells(inputs), output: cells(outputs) }));
  return table(JSON.stringify({ table: 1, enums: [], inputs, outputs, rows, fallback: rows[0]?.output ?? null }));
}

/** The most enums the format allows, each with the most values, each the type of one column; the last column of each side is a number. */
function mostEnums(): Table {
  const enums = Array.from({ length: MAX_ENUMS }, (_, e) => ({ name: `E${e}`, values: Array.from({ length: MAX_VALUES }, (_, v) => `v${v}`) }));
  const columns = (side: string, firstEnum: number): TableColumn[] => [...Array.from({ length: MAX_ENUMS / 2 }, (_, c) => ({ name: `${side}${c}`, type: `E${firstEnum + c}` })), { name: `${side}Count`, type: "nat" }].slice(-MAX_COLUMNS);
  const inputs = columns("i", 0);
  const outputs = columns("o", MAX_ENUMS / 2);
  const used = new Set([...inputs, ...outputs].map((column) => column.type));
  const cells = (side: readonly TableColumn[], row: number): Record<string, number | string> => Object.fromEntries(side.map((column, c) => [column.name, column.type === "nat" ? row : `v${(row + c) % MAX_VALUES}`]));
  const rows = Array.from({ length: MAX_ROWS }, (_, r) => ({ input: cells(inputs, r), output: cells(outputs, r) }));
  return table(JSON.stringify({ table: 1, enums: enums.filter((entry) => used.has(entry.name)), inputs, outputs, rows, fallback: null }));
}

test("the largest tables the reader accepts compile: the most numbers, and the most enum values", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    const numbers = mostNumbers();
    assert.deepEqual([numbers.rows.length, numbers.inputs.length, numbers.outputs.length], [MAX_ROWS, MAX_COLUMNS, MAX_COLUMNS]);
    const text = renderTableLean(numbers);
    write(dir, { "Table.lean": text, "lakefile.toml": renderLakefile("demo", ["Table"]) });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build).slice(0, 2000));
    assert.deepEqual(compiledModules(dir), ["Table"]);

    // The planted wrong input: the same table without the one option does not compile. So the
    // option is needed, and this test would notice a generator that dropped it.
    const withoutOption = text.replace("set_option maxRecDepth 1000000 in\n", "");
    assert.notEqual(withoutOption, text);
    write(dir, { "Table.lean": withoutOption });
    const bare = lakeBuild(tree, dir);
    assert.equal(exitStatus(bare), 1, output(bare).slice(0, 2000));
    assert.match(output(bare), /maximum recursion depth has been reached/);
  });
  withTree((tree) => {
    const dir = tree.component("demo");
    const enums = mostEnums();
    assert.equal(enums.rows.length, MAX_ROWS);
    assert.equal(enums.enums.length >= MAX_ENUMS - 2, true);
    assert.equal(enums.enums.every((entry) => entry.values.length === MAX_VALUES), true);
    write(dir, { "Table.lean": renderTableLean(enums), "lakefile.toml": renderLakefile("demo", ["Table"]) });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build).slice(0, 2000));
    assert.deepEqual(compiledModules(dir), ["Table"]);
  });
});
