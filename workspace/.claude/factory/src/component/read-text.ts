// Reads one text file of a component the strict way: a regular file (never through a symlink),
// valid UTF-8, no byte-order mark, bounded in size. Nothing is thrown; every outcome is a tagged value.
import { lstatSync, readFileSync } from "node:fs";

/** Far above any hand-written goal file, and small enough that a planted huge file cannot stall a check. */
export const MAX_TEXT_BYTES = 4 * 1024 * 1024;

export type TextFile =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "absent" }
  | { readonly kind: "problem"; readonly problem: string };

function errorCode(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" ? code : "UNKNOWN";
}

/** `label` is what the problem line calls the file, for example "factory.json"; `path` is never printed. */
export function readTextFile(path: string, label: string): TextFile {
  let bytes: Buffer;
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return { kind: "problem", problem: `${label} is a symlink` };
    if (!stat.isFile()) return { kind: "problem", problem: `${label} is not a regular file` };
    if (stat.size > MAX_TEXT_BYTES) return { kind: "problem", problem: `${label} is larger than ${MAX_TEXT_BYTES} bytes` };
    bytes = readFileSync(path);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return { kind: "absent" };
    return { kind: "problem", problem: `${label} cannot be read (${code})` };
  }
  let text: string;
  try {
    // ignoreBOM keeps a leading U+FEFF in the text, so it can be reported instead of silently dropped.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { kind: "problem", problem: `${label} is not valid UTF-8` };
  }
  if (text.charCodeAt(0) === 0xfeff) return { kind: "problem", problem: `${label} starts with a byte-order mark` };
  return { kind: "text", text };
}
