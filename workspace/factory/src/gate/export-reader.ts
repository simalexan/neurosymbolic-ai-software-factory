// Reads back the export the gate's exporter wrote, in the toolchain's `leanexport` NDJSON format,
// far enough to say three things: which Lean wrote it, which theorems it declares, and which
// axioms. Every checker accepts an empty export, so "the kernels accepted the file" means nothing
// until the gate has seen for itself that the theorems it audited are in that file.
//
// The format (toolchain source, LeanExport/Basic.lean): one JSON object per line with its keys in
// sorted order. A name is `{"in":N,"str":{"pre":P,"str":S}}` or `{"in":N,"num":{"pre":P,"i":I}}`,
// where index 0 is the empty name. A declaration is an object with the single key `thm`, `def`,
// `axiom`, `opaque`, `quot` or `inductive`; `thm` and `axiom` carry the index of their name.
import { closeSync, openSync, readSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import { compareCodeUnits } from "../util/paths.ts";

export type ExportSummary = {
  /** The Lean commit and version the first line names, or null. */
  readonly githash: string | null;
  readonly leanVersion: string | null;
  /** How many declaration records the file holds (an inductive block is one record). */
  readonly records: number;
  readonly theorems: ReadonlySet<string>;
  /** The axioms declared, sorted. */
  readonly axioms: readonly string[];
};

const RECORD_KEYS: readonly string[] = ["thm", "def", "axiom", "opaque", "quot", "inductive"];

function recordKey(line: string): string | null {
  for (const key of RECORD_KEYS) {
    if (line.startsWith(`{"${key}":`)) return key;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The summary of an export given line by line, or the first reason it cannot be read. Pure. */
export function summarizeExport(lines: Iterable<string>): ExportSummary | { problem: string } {
  const names = new Map<number, string>([[0, ""]]);
  const theorems = new Set<string>();
  const axioms = new Set<string>();
  let githash: string | null = null;
  let leanVersion: string | null = null;
  let records = 0;
  let lineNumber = 0;
  for (const line of lines) {
    lineNumber += 1;
    const isName = line.startsWith('{"in":');
    const key = isName ? null : recordKey(line);
    const isMeta = line.startsWith('{"meta":');
    if (!isName && key === null && !isMeta) continue;
    let parsed: Record<string, unknown> | null;
    try {
      parsed = asRecord(JSON.parse(line));
    } catch {
      return { problem: `line ${lineNumber} of the export is not JSON` };
    }
    if (parsed === null) return { problem: `line ${lineNumber} of the export is not an object` };

    if (isMeta) {
      const lean = asRecord(asRecord(parsed["meta"])?.["lean"]);
      if (typeof lean?.["githash"] === "string") githash = lean["githash"];
      if (typeof lean?.["version"] === "string") leanVersion = lean["version"];
    } else if (isName) {
      const index = parsed["in"];
      const str = asRecord(parsed["str"]);
      const num = asRecord(parsed["num"]);
      const part = str !== null ? str["str"] : num?.["i"];
      const pre = (str ?? num)?.["pre"];
      const parent = typeof pre === "number" ? names.get(pre) : undefined;
      if (typeof index !== "number" || parent === undefined || (typeof part !== "string" && typeof part !== "number")) return { problem: `line ${lineNumber} of the export is not a name the gate can read` };
      names.set(index, parent === "" ? String(part) : `${parent}.${part}`);
    } else if (key !== null) {
      records += 1;
      if (key === "thm" || key === "axiom") {
        const nameIndex = asRecord(parsed[key])?.["name"];
        const name = typeof nameIndex === "number" ? names.get(nameIndex) : undefined;
        if (name === undefined) return { problem: `line ${lineNumber} of the export declares a constant whose name was not written before it` };
        (key === "thm" ? theorems : axioms).add(name);
      }
    }
  }
  return { githash, leanVersion, records, theorems, axioms: [...axioms].sort(compareCodeUnits) };
}

/** The lines of a file, read in pieces, so a large export is never held in memory whole. */
export function* linesOfFile(path: string): Generator<string> {
  const fd = openSync(path, "r");
  try {
    const decoder = new StringDecoder("utf8");
    const chunk = Buffer.alloc(1 << 20);
    let rest = "";
    for (;;) {
      const read = readSync(fd, chunk, 0, chunk.length, null);
      if (read === 0) break;
      const text = rest + decoder.write(chunk.subarray(0, read));
      const parts = text.split("\n");
      rest = parts.pop() ?? "";
      yield* parts;
    }
    rest += decoder.end();
    if (rest !== "") yield rest;
  } finally {
    closeSync(fd);
  }
}

export function readExport(path: string): ExportSummary | { problem: string } {
  try {
    return summarizeExport(linesOfFile(path));
  } catch {
    return { problem: "the export file cannot be read" };
  }
}
