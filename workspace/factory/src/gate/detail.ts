// The text of a check line. A detail is one printable line with no absolute path in it, so the
// same files give the same bytes on every run and every machine with the same toolchain.
import { hidesOrReorders, isC1Control } from "../component/control-chars.ts";

const DEFAULT_LIMIT = 600;

/**
 * Collapses every run of whitespace and control characters to one space, trims, and cuts at
 * `limit` characters. A character that hides or reorders text (control-chars.ts) and a C1 control
 * is written as `\u{hex}`: a detail often quotes a component's own text, such as a string literal
 * in a Lean error, and the gate's line must show what is there, in the order it is there.
 */
export function oneLine(text: string, limit: number = DEFAULT_LIMIT): string {
  let out = "";
  let gap = false;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const blank = code <= 0x20 || code === 0x7f || code === 0x85 || code === 0xa0 || code === 0x2028 || code === 0x2029;
    if (blank) {
      gap = out !== "";
    } else {
      if (gap) out += " ";
      gap = false;
      out += hidesOrReorders(code) || isC1Control(code) ? `\\u{${code.toString(16)}}` : char;
    }
  }
  const chars = [...out];
  return chars.length <= limit ? out : `${chars.slice(0, limit - 1).join("")}…`;
}

export type Scrub = (text: string) => string;

/**
 * Replaces each absolute folder a child process may print by a fixed word. Longer folders are
 * replaced first, so a build tree inside the home folder reads `<tree>`, not `<home>/…`.
 */
export function scrubber(folders: readonly { readonly path: string; readonly word: string }[]): Scrub {
  const known = folders.filter((folder) => folder.path.length > 1).sort((a, b) => b.path.length - a.path.length);
  return (text) => known.reduce((current, folder) => current.split(folder.path).join(folder.word), text);
}

/** "1 file" or "3 files". */
export function count(n: number, singular: string, plural: string = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** The detail of a check with problems: the one problem, or how many and the first. */
export function firstOf(problems: readonly string[]): string {
  const first = problems[0] ?? "";
  return problems.length === 1 ? first : `${problems.length} problems; first: ${first}`;
}

/** The detail of a check whose precondition failed. It did not look at anything, and says so. */
export function notRun(because: readonly string[]): string {
  return `not run: ${because.join(", ")} failed`;
}
