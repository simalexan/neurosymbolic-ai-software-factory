// The files a gate run depends on, each read from disk exactly once.
// The bytes read here are the bytes the gate hashes, checks and compiles: every later step works
// on the copy the gate wrote from memory, never on the live file again. At the end each live file
// is hashed once more and compared, so a file that changed while the gate ran is reported.
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { sha256OfBytes } from "../frozen/hash.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { MAX_INPUT_BYTES } from "./pins.ts";

export type InputFile = {
  /** How the file is named in a verdict's input list: relative to the workspace layout, forward slashes. */
  readonly label: string;
  /** Where the live file is. Never printed. */
  readonly source: string;
  readonly bytes: Buffer;
  readonly sha256: string;
};

export type ReadOutcome = { readonly file: InputFile } | { readonly problem: string };

function errorCode(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" ? code : "UNKNOWN";
}

/**
 * Reads one regular file. A symlink in the last place is refused by the open itself (O_NOFOLLOW),
 * and the size and type are taken from the open file, so what is checked is what is read.
 */
export function readInput(source: string, label: string): ReadOutcome {
  let fd: number;
  try {
    fd = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return { problem: `${label} is missing` };
    if (code === "ELOOP" || code === "EMLINK") return { problem: `${label} is a symlink` };
    return { problem: `${label} cannot be read (${code})` };
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) return { problem: `${label} is not a regular file` };
    if (stat.size > MAX_INPUT_BYTES) return { problem: `${label} is larger than ${MAX_INPUT_BYTES} bytes` };
    const bytes = readFileSync(fd);
    return { file: { label, source, bytes, sha256: sha256OfBytes(bytes) } };
  } catch (error) {
    return { problem: `${label} cannot be read (${errorCode(error)})` };
  } finally {
    closeSync(fd);
  }
}

/** The input list: one line `<sha256><2 spaces><label>` per file, sorted by label. `shasum -a 256 -c` reads it. */
export function inputLines(files: readonly InputFile[]): string {
  return [...files]
    .sort((a, b) => compareCodeUnits(a.label, b.label))
    .map((file) => `${file.sha256}  ${file.label}\n`)
    .join("");
}

/** A verdict's `inputs`: SHA-256 over the input list. */
export function inputsDigest(files: readonly InputFile[]): string {
  return sha256OfBytes(Buffer.from(inputLines(files), "utf8"));
}

/** One problem line per input file whose live bytes no longer hash to what the gate read, sorted by label. */
export function changedInputs(files: readonly InputFile[]): string[] {
  const problems: string[] = [];
  for (const file of [...files].sort((a, b) => compareCodeUnits(a.label, b.label))) {
    const again = readInput(file.source, file.label);
    if ("problem" in again) problems.push(`${again.problem} (it was read before the build)`);
    else if (again.file.sha256 !== file.sha256) problems.push(`${file.label} changed while the gate ran`);
  }
  return problems;
}

/** The text of an input file when it is valid UTF-8, otherwise null. Lean reads nothing else. */
export function textOf(file: InputFile): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.bytes);
  } catch {
    return null;
  }
}
