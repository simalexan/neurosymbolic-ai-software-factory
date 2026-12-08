// frozen.sha256: the record that the person's goal files have not changed since approval.
// One line per file, `<64 lowercase hex><2 spaces><path>\n`, sorted by path. `shasum -a 256 -c`
// accepts the file, but shasum skips a malformed line without a word, so the gate reads it with
// the strict parser here and never through shasum.
import { lstatSync } from "node:fs";
import { join } from "node:path";
import type { Manifest } from "../types.ts";
import { printable } from "../component/control-chars.ts";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { isSafeRelativePath } from "../component/safe-path.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { sha256OfFile } from "./hash.ts";

export const FROZEN_FILE = "frozen.sha256";

export type FrozenEntry = { path: string; sha256: string };

const DIGEST = /^[0-9a-f]{64}$/;
const LINE = /^([0-9a-f]{64}) {2}(.+)$/;
const LINE_WITH_UPPERCASE = /^[0-9A-Fa-f]{64} {2}./;

/**
 * The text of frozen.sha256 for these entries, sorted by path. Throws on an empty list, a digest
 * that is not 64 lowercase hex digits, an unsafe path or a path given twice: such a file would
 * not pass parseFrozen, and a freeze must not write a record the gate then rejects.
 */
export function renderFrozen(entries: readonly FrozenEntry[]): string {
  if (entries.length === 0) throw new TypeError("renderFrozen: nothing to freeze");
  const sorted = [...entries].sort((a, b) => compareCodeUnits(a.path, b.path));
  sorted.forEach((entry, index) => {
    if (!DIGEST.test(entry.sha256)) throw new TypeError("renderFrozen: a digest is not 64 lowercase hex digits");
    if (!isSafeRelativePath(entry.path)) throw new TypeError("renderFrozen: a path is not a plain relative path");
    if (index > 0 && sorted[index - 1]?.path === entry.path) throw new TypeError(`renderFrozen: ${entry.path} is listed twice`);
  });
  return sorted.map((entry) => `${entry.sha256}  ${entry.path}\n`).join("");
}

/**
 * The entries of a frozen.sha256 text. Problems: an empty file, a carriage return, a missing final
 * newline, an empty or malformed line, uppercase hex, an unsafe path, a path listed twice, paths
 * out of order. Accepted text is canonical: renderFrozen of the result gives the same bytes back.
 */
export function parseFrozen(text: string): Result<FrozenEntry[]> {
  if (text === "") return fail([`${FROZEN_FILE} is empty`]);
  if (text.includes("\r")) return fail([`${FROZEN_FILE} has carriage returns (line ends must be LF)`]);
  const problems: string[] = [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  else problems.push(`${FROZEN_FILE} does not end with a newline`);

  const entries: FrozenEntry[] = [];
  const seen = new Set<string>();
  let sorted = true;
  lines.forEach((line, index) => {
    const at = `${FROZEN_FILE} line ${index + 1}`;
    const match = LINE.exec(line);
    if (match === null) {
      if (line === "") problems.push(`${at} is empty`);
      else if (LINE_WITH_UPPERCASE.test(line)) problems.push(`${at}: the hash has uppercase letters`);
      else problems.push(`${at} is not <64 lowercase hex digits><2 spaces><path>`);
      return;
    }
    const sha256 = match[1] ?? "";
    const path = match[2] ?? "";
    if (!isSafeRelativePath(path)) {
      problems.push(`${at}: unsafe path ${printable(JSON.stringify(path))}`);
      return;
    }
    if (seen.has(path)) {
      problems.push(`${at}: ${path} is listed twice`);
      return;
    }
    const previous = entries[entries.length - 1];
    if (previous !== undefined && compareCodeUnits(previous.path, path) > 0) sorted = false;
    seen.add(path);
    entries.push({ path, sha256 });
  });
  if (!sorted) problems.push(`${FROZEN_FILE}: the paths are not in sorted order`);
  return problems.length > 0 ? fail(problems) : ok(entries);
}

/** The entries of frozen.sha256 in `dir`. A missing file is a problem: the component is not frozen. */
export function readFrozen(dir: string): Result<FrozenEntry[]> {
  const file = readTextFile(join(dir, FROZEN_FILE), FROZEN_FILE);
  if (file.kind === "absent") return fail([`${FROZEN_FILE} is missing: the component is not frozen`]);
  if (file.kind === "problem") return fail([file.problem]);
  return parseFrozen(file.text);
}

function hashOrProblem(dir: string, path: string): { sha256: string } | { problem: string } {
  if (!isSafeRelativePath(path)) return { problem: `${printable(JSON.stringify(path))} is not a plain relative path` };
  try {
    // sha256OfFile refuses a symlink in the last place only; a linked folder on the way there
    // would let the same path name a file outside the component.
    const segments = path.split("/");
    for (let depth = 1; depth < segments.length; depth += 1) {
      if (!lstatSync(join(dir, ...segments.slice(0, depth))).isDirectory()) return { problem: `${path} is not inside a real folder` };
    }
    return { sha256: sha256OfFile(join(dir, path)) };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return { problem: `${path} is missing` };
    return { problem: `${path} cannot be hashed (it is not a regular file, or cannot be read)` };
  }
}

/** The entries a freeze writes: the current digest of each path, read from `dir`. Sorted by path. */
export function hashFrozenFiles(dir: string, paths: readonly string[]): Result<FrozenEntry[]> {
  const problems: string[] = [];
  const entries: FrozenEntry[] = [];
  for (const path of [...new Set(paths)].sort(compareCodeUnits)) {
    const hashed = hashOrProblem(dir, path);
    if ("problem" in hashed) problems.push(hashed.problem);
    else entries.push({ path, sha256: hashed.sha256 });
  }
  return problems.length > 0 ? fail(problems) : ok(entries);
}

/**
 * The gate's `frozen` check: frozen.sha256 exists and parses strictly, it lists exactly the
 * manifest's frozen paths, and every listed file still has its recorded digest.
 *
 * What it does not show: that the recorded digests are the ones the person approved. The record
 * sits in the same folder as the files, and whoever can rewrite a goal file can rewrite its line.
 * Tying the record to an approval is the job of approval.json and of version control.
 */
export function verifyFrozen(dir: string, manifest: Pick<Manifest, "frozen">): { ok: boolean; detail: string; problems: string[] } {
  const read = readFrozen(dir);
  const problems: string[] = read.ok ? [] : [...read.problems];
  if (read.ok) {
    const wanted = new Set(manifest.frozen);
    const listed = new Set(read.value.map((entry) => entry.path));
    for (const path of [...wanted].sort(compareCodeUnits)) {
      if (!listed.has(path)) problems.push(`${FROZEN_FILE} does not list ${printable(JSON.stringify(path))}, which factory.json freezes`);
    }
    for (const entry of read.value) {
      if (!wanted.has(entry.path)) {
        problems.push(`${FROZEN_FILE} lists ${entry.path}, which factory.json does not freeze`);
        continue;
      }
      const hashed = hashOrProblem(dir, entry.path);
      if ("problem" in hashed) problems.push(hashed.problem);
      else if (hashed.sha256 !== entry.sha256) problems.push(`${entry.path} has changed since it was frozen`);
    }
    if (wanted.size === 0) problems.push("factory.json freezes nothing");
  }
  const ok = problems.length === 0;
  const first = problems[0] ?? "";
  const count = read.ok ? read.value.length : 0;
  const detail = ok ? `${count} frozen files match ${FROZEN_FILE}` : problems.length === 1 ? first : `${problems.length} problems; first: ${first}`;
  return { ok, detail, problems };
}

/**
 * Whether the folder holds a frozen.sha256 at all. Deliberately not "a valid one": a component
 * with a damaged record still counts as frozen, so its gate runs and reports the damage instead
 * of the component dropping out of the list of frozen components.
 */
export function isFrozenComponent(dir: string): boolean {
  try {
    lstatSync(join(dir, FROZEN_FILE));
    return true;
  } catch {
    return false;
  }
}
