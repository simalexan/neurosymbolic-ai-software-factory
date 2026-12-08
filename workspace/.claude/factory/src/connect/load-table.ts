// The production side of the shared table: read the same connect/table.json the Lean files were
// generated from, validate it with the same reader, and look a row up.
//
// For production code (a Lambda, a service). Import this module, call `loadTable` once at start-up
// with the path of the very file the component holds (not a copy: a copy can drift), and call
// `lookupRow` per request. Both throw instead of guessing: a table that fails the reader, or a
// lookup with a column missing or a value of the wrong type, is a bug to see at once, not a case
// for the fallback.
//
// What this ties: the rows the production code reads are the rows Lean compiled, when the gate's
// `table` check passes on the same file. What it does not tie: everything the production code does
// before the lookup and after it. Lean checked the Lean files, not this code.
import { readFileSync } from "node:fs";
import { cellsKey, parseTable, type Table, type TableCells, type TableColumn, type TableValue } from "./table-format.ts";

export type { Table, TableCells, TableColumn, TableEnum, TableRow, TableValue } from "./table-format.ts";

/** Thrown by `loadTable` with every problem of the file, and by `lookupRow` for an input that does not fit the columns. */
export class TableError extends Error {
  readonly problems: readonly string[];
  constructor(summary: string, problems: readonly string[]) {
    super([summary, ...problems.map((problem) => `  ${problem}`)].join("\n"));
    this.name = "TableError";
    this.problems = problems;
  }
}

/** The table in the file at `path`, frozen. Throws TableError when the file cannot be read or is not a valid table. */
export function loadTable(path: string): Table {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(path));
  } catch {
    throw new TableError("the table file cannot be read as UTF-8 text", []);
  }
  const parsed = parseTable(text, "table");
  if (!parsed.ok) throw new TableError("the table file is not a valid table", parsed.problems);
  return parsed.value;
}

function fits(column: TableColumn, value: TableValue | undefined, table: Table): boolean {
  if (column.type === "bool") return typeof value === "boolean";
  if (column.type === "nat") return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  return typeof value === "string" && (table.enums.find((entry) => entry.name === column.type)?.values.includes(value) ?? false);
}

/**
 * The output of the row whose input equals `input`, or the table's fallback when no row has that
 * input (null when the table has no fallback). There is at most one such row: the reader refuses a
 * table with two rows for one input.
 *
 * `input` must give exactly the input columns, each a value of its type; otherwise TableError.
 * The Lean side of the same lookup, for a handler built from the table:
 *   ((Table.rows.find? (fun r => r.input = i)).map (·.output)).getD Table.fallback
 */
export function lookupRow(table: Table, input: TableCells): TableCells | null {
  const problems: string[] = [];
  const names = table.inputs.map((column) => column.name);
  for (const key of Object.keys(input).sort()) {
    if (!names.includes(key)) problems.push(`${key} is not an input column`);
  }
  for (const column of table.inputs) {
    if (!Object.hasOwn(input, column.name)) problems.push(`${column.name} is missing`);
    else if (!fits(column, input[column.name], table)) problems.push(`${column.name} is not a value of type ${column.type}`);
  }
  if (problems.length > 0) throw new TableError("the lookup input does not fit the table's input columns", problems);
  const key = cellsKey(table.inputs, input);
  const row = table.rows.find((candidate) => cellsKey(table.inputs, candidate.input) === key);
  return row === undefined ? table.fallback : row.output;
}
