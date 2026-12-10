// connect/table.json: the one data file that the Lean files and the production code both read
// (step 13, the cheapest tie). This is its strict reader, used by the generator of Table.lean, by
// the gate's `table` check and by the loader for production code, so all three read it one way.
//
// The format, version 1. Every key is required and no other key is allowed.
//
//   {
//     "table": 1,
//     "enums":   [ { "name": "Call", "values": ["press", "noise"] } ],
//     "inputs":  [ { "name": "call", "type": "Call" }, { "name": "rung", "type": "bool" } ],
//     "outputs": [ { "name": "response", "type": "Response" } ],
//     "rows":    [ { "input": { "call": "press", "rung": false }, "output": { "response": "ring" } } ],
//     "fallback": { "response": "silent" }
//   }
//
// - A column's type is "bool", "nat" or the name of an enum listed in `enums`.
// - A row gives every input column and every output column a value of its type.
// - No two rows have the same input, so which row applies never depends on the order of the rows.
// - `fallback` is the outcome when no row matches: every output column, or null when there is none.
//
// What the format leaves out: it is data. It says nothing about what the code on either side does
// with a row once it has found it, and nothing makes either side read the file at all.
import { arrayField, inside, objectWithKeys, reportRepeats, shown, stringField, type Where } from "../component/json-fields.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseStrictJson, type JsonObject, type JsonValue } from "../component/strict-json.ts";
import { reservedTypeProblem, reservedWordProblem } from "./reserved-names.ts";

export const TABLE_JSON = "connect/table.json";

export type TableEnum = { readonly name: string; readonly values: readonly string[] };
/** `type` is "bool", "nat" or the name of an enum of the table. */
export type TableColumn = { readonly name: string; readonly type: string };
/** A boolean for a bool column, a whole number from 0 up for a nat column, a listed value for an enum column. */
export type TableValue = boolean | number | string;
export type TableCells = Readonly<Record<string, TableValue>>;
export type TableRow = { readonly input: TableCells; readonly output: TableCells };

export type Table = {
  readonly table: 1;
  readonly enums: readonly TableEnum[];
  readonly inputs: readonly TableColumn[];
  readonly outputs: readonly TableColumn[];
  readonly rows: readonly TableRow[];
  readonly fallback: TableCells | null;
};

const TOP_KEYS = ["table", "enums", "inputs", "outputs", "rows", "fallback"];
const ENUM_KEYS = ["name", "values"];
const COLUMN_KEYS = ["name", "type"];
const ROW_KEYS = ["input", "output"];

const TYPE_NAME = /^[A-Z][A-Za-z0-9]*$/;
const WORD_NAME = /^[a-z][A-Za-z0-9]*$/;
const MAX_NAME_LENGTH = 64;

// Arbitrary, and above what a person can review. They keep a planted huge file from stalling a
// check, and they are sizes tests/lean/connect compiles on Lean 4.36.0 in seconds: the most rows
// and columns with every cell a different number, and thirty enums of the most values. A proof
// by `by decide` over all rows of a large table needs `set_option maxRecDepth` raised in the
// file that states it; the default is enough for about a hundred rows.
export const MAX_ENUMS = 32;
export const MAX_VALUES = 128;
/** Per side: at most this many input columns and this many output columns. */
export const MAX_COLUMNS = 16;
export const MAX_ROWS = 1024;

function typeNameProblem(name: string): string | null {
  if (!TYPE_NAME.test(name) || name.length > MAX_NAME_LENGTH) return `must start with a capital letter and hold at most ${MAX_NAME_LENGTH} letters and digits`;
  const reserved = reservedTypeProblem(name);
  return reserved === null ? null : `may not be ${JSON.stringify(name)}: ${reserved}`;
}

function wordNameProblem(name: string): string | null {
  if (!WORD_NAME.test(name) || name.length > MAX_NAME_LENGTH) return `must start with a small letter and hold at most ${MAX_NAME_LENGTH} letters and digits`;
  const reserved = reservedWordProblem(name);
  return reserved === null ? null : `may not be ${JSON.stringify(name)}: ${reserved}`;
}

function tooMany(file: string, key: string, count: number, limit: number, problems: string[]): boolean {
  if (count <= limit) return false;
  problems.push(`${file}: ${key} holds ${count} entries, and the limit is ${limit}`);
  return true;
}

function readEnums(top: JsonObject, where: Where, problems: string[]): TableEnum[] | null {
  const list = arrayField(top, "enums", where, problems);
  if (list === null || tooMany(where.file, "enums", list.length, MAX_ENUMS, problems)) return null;
  const out: TableEnum[] = [];
  const names: [string, string][] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `enums[${index}]`);
    const object = objectWithKeys(entry, `enums[${index}]`, here, ENUM_KEYS, problems);
    if (object === null) return;
    let name = stringField(object, "name", here, problems);
    const nameIsBad = name === null ? null : typeNameProblem(name);
    if (nameIsBad !== null) {
      problems.push(`${where.file}: enums[${index}].name ${nameIsBad}, found ${shown(name)}`);
      name = null;
    }
    if (name !== null) names.push([`enums[${index}].name`, name]);
    const valueList = arrayField(object, "values", here, problems);
    if (valueList === null || tooMany(where.file, `enums[${index}].values`, valueList.length, MAX_VALUES, problems)) return;
    // Lean accepts a type with no value, but no row could then be written for its column.
    if (valueList.length === 0) problems.push(`${where.file}: enums[${index}].values must list at least one value`);
    const values: string[] = [];
    valueList.forEach((value, valueIndex) => {
      const at = `${where.file}: enums[${index}].values[${valueIndex}]`;
      if (typeof value !== "string") problems.push(`${at} must be a string, found ${shown(value)}`);
      else if (wordNameProblem(value) !== null) problems.push(`${at} ${wordNameProblem(value)}, found ${shown(value)}`);
      else values.push(value);
    });
    reportRepeats(where.file, "an enum value", values.map((value, valueIndex) => [`enums[${index}].values[${valueIndex}]`, value] as const), problems);
    if (name !== null && values.length === valueList.length && values.length > 0) out.push({ name, values });
  });
  reportRepeats(where.file, "an enum name", names, problems);
  return out.length === list.length ? out : null;
}

function readColumns(top: JsonObject, key: "inputs" | "outputs", enums: readonly TableEnum[] | null, where: Where, problems: string[]): TableColumn[] | null {
  const list = arrayField(top, key, where, problems);
  if (list === null || tooMany(where.file, key, list.length, MAX_COLUMNS, problems)) return null;
  // A table with no input is a constant and one with no output decides nothing.
  if (list.length === 0) problems.push(`${where.file}: ${key} must list at least one column`);
  const out: TableColumn[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `${key}[${index}]`);
    const object = objectWithKeys(entry, `${key}[${index}]`, here, COLUMN_KEYS, problems);
    if (object === null) return;
    let name = stringField(object, "name", here, problems);
    const nameIsBad = name === null ? null : wordNameProblem(name);
    if (nameIsBad !== null) {
      problems.push(`${where.file}: ${key}[${index}].name ${nameIsBad}, found ${shown(name)}`);
      name = null;
    }
    let type = stringField(object, "type", here, problems);
    // With the enums unreadable a type cannot be checked; the enums' own problems are already listed.
    if (type !== null && type !== "bool" && type !== "nat" && enums !== null && !enums.some((entry) => entry.name === type)) {
      problems.push(`${where.file}: ${key}[${index}].type must be "bool", "nat" or the name of an enum listed in enums, found ${shown(type)}`);
      type = null;
    }
    if (name !== null && type !== null) out.push({ name, type });
  });
  return out.length === list.length && list.length > 0 ? out : null;
}

/** The cells of one row side or of the fallback: exactly the columns, each with a value of its type. */
function readCells(value: JsonValue | undefined, what: string, columns: readonly TableColumn[], enums: readonly TableEnum[], where: Where, problems: string[]): TableCells | null {
  const object = objectWithKeys(
    value,
    what,
    where,
    columns.map((column) => column.name),
    problems,
  );
  if (object === null) return null;
  const cells: [string, TableValue][] = [];
  for (const column of columns) {
    if (!Object.hasOwn(object, column.name)) continue;
    const cell = object[column.name];
    const at = `${where.file}: ${where.path}${column.name}`;
    if (column.type === "bool") {
      if (typeof cell === "boolean") cells.push([column.name, cell]);
      else problems.push(`${at} must be true or false (a bool column), found ${shown(cell)}`);
    } else if (column.type === "nat") {
      // Past 2^53 a JSON number no longer names one whole number, so the two readers could differ.
      if (typeof cell === "number" && Number.isSafeInteger(cell) && cell >= 0) cells.push([column.name, cell === 0 ? 0 : cell]);
      else problems.push(`${at} must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER} (a nat column), found ${shown(cell)}`);
    } else {
      const values = enums.find((entry) => entry.name === column.type)?.values ?? [];
      if (typeof cell === "string" && values.includes(cell)) cells.push([column.name, cell]);
      else problems.push(`${at} must be one of the values of ${column.type} (${values.join(", ")}), found ${shown(cell)}`);
    }
  }
  return cells.length === columns.length ? Object.freeze(Object.fromEntries(cells)) : null;
}

/** The values of `cells` in column order, as one string: equal strings mean equal cells. */
export function cellsKey(columns: readonly TableColumn[], cells: TableCells): string {
  return JSON.stringify(columns.map((column) => cells[column.name]));
}

/** Both sides share one table object for the life of a process; a frozen one cannot be edited into disagreement. */
function deepFreeze(table: Table): Table {
  for (const entry of table.enums) {
    Object.freeze(entry.values);
    Object.freeze(entry);
  }
  for (const column of [...table.inputs, ...table.outputs]) Object.freeze(column);
  for (const row of table.rows) Object.freeze(row);
  for (const list of [table.enums, table.inputs, table.outputs, table.rows]) Object.freeze(list);
  return Object.freeze(table);
}

/**
 * The table in `text`, frozen, or every problem found, one line each, starting with `file`.
 * `file` is only what the problem lines call the text.
 */
export function parseTable(text: string, file: string = TABLE_JSON): Result<Table> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${file} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file, path: "" };
  const top = objectWithKeys(json.value, "the file", where, TOP_KEYS, problems);
  if (top === null) return fail(problems);

  if (Object.hasOwn(top, "table") && top["table"] !== 1) problems.push(`${file}: table must be 1 (the version of this format), found ${shown(top["table"])}`);

  const enums = readEnums(top, where, problems);
  const inputs = readColumns(top, "inputs", enums, where, problems);
  const outputs = readColumns(top, "outputs", enums, where, problems);

  // One name, one column: production code may hold a row as one flat record.
  const columnNames = [...(inputs ?? []).map((column, index) => [`inputs[${index}].name`, column.name] as const), ...(outputs ?? []).map((column, index) => [`outputs[${index}].name`, column.name] as const)];
  reportRepeats(file, "a column name", columnNames, problems);

  if (enums !== null && inputs !== null && outputs !== null) {
    enums.forEach((entry, index) => {
      const used = [...inputs, ...outputs].some((column) => column.type === entry.name);
      if (!used) problems.push(`${file}: enums[${index}] (${entry.name}) is the type of no column`);
    });
  }

  const rowList = arrayField(top, "rows", where, problems);
  const rows: TableRow[] = [];
  let fallback: TableCells | null = null;
  const fallbackValue = top["fallback"];
  const columnsAreKnown = enums !== null && inputs !== null && outputs !== null;

  if (rowList !== null && !tooMany(file, "rows", rowList.length, MAX_ROWS, problems)) {
    // A table with no row ties nothing: every property of "every row" would hold of it.
    if (rowList.length === 0) problems.push(`${file}: rows must list at least one row`);
    if (columnsAreKnown) {
      const firstWithInput = new Map<string, number>();
      rowList.forEach((entry, index) => {
        const here = inside(where, `rows[${index}]`);
        const object = objectWithKeys(entry, `rows[${index}]`, here, ROW_KEYS, problems);
        if (object === null) return;
        const input = Object.hasOwn(object, "input") ? readCells(object["input"], `rows[${index}].input`, inputs, enums, inside(here, "input"), problems) : null;
        const output = Object.hasOwn(object, "output") ? readCells(object["output"], `rows[${index}].output`, outputs, enums, inside(here, "output"), problems) : null;
        if (input === null) return;
        const key = cellsKey(inputs, input);
        const first = firstWithInput.get(key);
        if (first === undefined) firstWithInput.set(key, index);
        else problems.push(`${file}: rows[${index}].input repeats rows[${first}].input (each input has one row, so no reader has to choose between two)`);
        if (output !== null) rows.push({ input, output });
      });
    }
  }
  if (columnsAreKnown && Object.hasOwn(top, "fallback") && fallbackValue !== null) {
    fallback = readCells(fallbackValue, "fallback (the outcome when no row matches, or null)", outputs, enums, inside(where, "fallback"), problems);
  }

  if (problems.length > 0) return fail(problems);
  if (enums === null || inputs === null || outputs === null || rowList === null || rows.length !== rowList.length) {
    // Unreachable while every null above comes with a problem line; kept so a future gap fails closed.
    return fail([`${file} could not be read`]);
  }
  return ok(deepFreeze({ table: 1, enums, inputs, outputs, rows, fallback }));
}
