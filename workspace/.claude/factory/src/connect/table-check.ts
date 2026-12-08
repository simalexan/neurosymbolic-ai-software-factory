// The `table` check: Table.lean is, byte for byte, what the generator gives for connect/table.json.
//
// CLAIM when it passes with a table present: the rows Lean compiles as `Table.rows` are the rows of
// connect/table.json, as far as parseTable and renderTableLean are right. Those two are what is
// trusted here; tests/lean/connect compiles what they produce.
//
// WHAT IT DOES NOT SHOW: that any Lean file uses `Table.rows`, that the production code reads the
// same file, or what either side does with a row. A component with no table passes: the table is
// optional, and the report says when there is none.
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MAX_TEXT_BYTES } from "../component/read-text.ts";
import { parseTable, TABLE_JSON, type Table } from "./table-format.ts";
import { renderTableLean, TABLE_LEAN } from "./table-lean.ts";

export type TableCheck = {
  ok: boolean;
  detail: string;
  problems: string[];
  /** The table, when connect/table.json is present and valid; null otherwise. Present also when Table.lean is stale. */
  table: Table | null;
};

const REGENERATE = "run connect.ts table for this component";

function decode(bytes: Uint8Array): string | null {
  try {
    // ignoreBOM keeps a byte-order mark in the text, where the strict JSON reader then refuses it.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

function firstDifferentLine(a: string, b: string): number {
  const left = a.split("\n");
  const right = b.split("\n");
  let line = 0;
  while (line < left.length && line < right.length && left[line] === right[line]) line += 1;
  return line + 1;
}

function failed(problems: string[], table: Table | null): TableCheck {
  const first = problems[0] ?? "";
  return { ok: false, detail: problems.length === 1 ? first : `${problems.length} problems; first: ${first}`, problems, table };
}

/**
 * The check on the bytes of the two files; null stands for a file that does not exist. Pure: it
 * reads nothing and writes nothing, so a gate can hand it exactly the bytes it hashed.
 */
export function checkTableBytes(tableJson: Uint8Array | null, tableLean: Uint8Array | null): TableCheck {
  if (tableJson === null) {
    if (tableLean === null) return { ok: true, detail: `no table (neither ${TABLE_JSON} nor ${TABLE_LEAN} exists)`, problems: [], table: null };
    return failed([`${TABLE_LEAN} exists but ${TABLE_JSON} does not: a generated file without its source (restore the JSON or delete ${TABLE_LEAN})`], null);
  }
  const text = decode(tableJson);
  if (text === null) return failed([`${TABLE_JSON} is not valid UTF-8`], null);
  const parsed = parseTable(text);
  if (!parsed.ok) return failed(parsed.problems, null);
  const table = parsed.value;
  if (tableLean === null) return failed([`${TABLE_LEAN} is missing: ${REGENERATE}`], table);
  const expected = renderTableLean(table);
  if (!Buffer.from(expected, "utf8").equals(tableLean)) {
    const found = decode(tableLean);
    const where = found === null ? "it is not valid UTF-8" : `first difference at line ${firstDifferentLine(expected, found)}`;
    return failed([`${TABLE_LEAN} is not the text ${TABLE_JSON} generates (${where}): ${REGENERATE}`], table);
  }
  const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
  const fallback = table.fallback === null ? "no fallback" : "a fallback";
  return {
    ok: true,
    detail: `${TABLE_LEAN} is the text ${TABLE_JSON} generates (${count(table.rows.length, "row")}, ${count(table.inputs.length, "input column")}, ${count(table.outputs.length, "output column")}, ${fallback})`,
    problems: [],
    table,
  };
}

type FileBytes = { kind: "bytes"; bytes: Uint8Array } | { kind: "absent" } | { kind: "problem"; problem: string };

/** A regular file's bytes. A symlink or anything else that is not a regular file is a problem, never followed. */
export function readBytes(path: string, label: string): FileBytes {
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return { kind: "problem", problem: `${label} is a symlink` };
    if (!stat.isFile()) return { kind: "problem", problem: `${label} is not a regular file` };
    if (stat.size > MAX_TEXT_BYTES) return { kind: "problem", problem: `${label} is larger than ${MAX_TEXT_BYTES} bytes` };
    return { kind: "bytes", bytes: readFileSync(path) };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return { kind: "absent" };
    return { kind: "problem", problem: `${label} cannot be read (${typeof code === "string" ? code : "UNKNOWN"})` };
  }
}

/** True when `path` is a symlink. A table read through a linked folder is not the component's own file. */
function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The `table` check for the component folder `dir`. Reads two files; writes nothing. */
export function checkTable(dir: string): TableCheck {
  if (isSymlink(join(dir, dirname(TABLE_JSON)))) return failed([`${dirname(TABLE_JSON)} is a symlink`], null);
  const json = readBytes(join(dir, TABLE_JSON), TABLE_JSON);
  const lean = readBytes(join(dir, TABLE_LEAN), TABLE_LEAN);
  const problems = [json, lean].flatMap((file) => (file.kind === "problem" ? [file.problem] : []));
  if (problems.length > 0) return failed(problems, null);
  return checkTableBytes(json.kind === "bytes" ? json.bytes : null, lean.kind === "bytes" ? lean.bytes : null);
}
