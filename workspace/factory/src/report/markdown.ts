// How the report writes text that came from a file: always as one Markdown code span.
//
// Two reasons. A code span shows a sentence character for character, where plain Markdown would
// read a star or an underscore in it as formatting. And the claims check exempts code formatting,
// so a goal that itself says "guaranteed" cannot make the report fail its own check. Every string
// that is not fixed text of the report goes through `code`.

import { hidesOrReorders, isC1Control } from "../component/control-chars.ts";

const BACKSLASH = String.fromCharCode(0x5c);

/**
 * `text` with every character that would break a line, hide or reorder written as an escape, so a
 * span stays on one line and shows what it holds: C0 controls, DEL, the C1 controls, and every
 * character control-chars.ts lists as taking no space or changing the order of text (the line and
 * paragraph separators among them). The joiners and direction marks that list leaves out on
 * purpose are shown as they are.
 */
export function visible(text: string): string {
  let out = "";
  for (const char of text) {
    const point = char.codePointAt(0) ?? 0;
    const breaksOrHides = point < 0x20 || point === 0x7f || isC1Control(point) || hidesOrReorders(point);
    out += breaksOrHides ? `${BACKSLASH}u{${point.toString(16)}}` : char;
  }
  return out;
}

/**
 * `text` as one code span that shows it exactly, whatever it holds. The delimiter is one backtick
 * longer than the longest run of backticks inside, as Markdown requires, and a space pads the
 * span where Markdown would otherwise read its first or last character as part of the delimiter.
 */
export function code(text: string): string {
  const shown = visible(text);
  if (shown === "") return "(empty)";
  let longest = 0;
  for (const run of shown.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  const fence = "`".repeat(longest + 1);
  const spacesBothEnds = shown.startsWith(" ") && shown.endsWith(" ") && shown.trim() !== "";
  const pad = shown.startsWith("`") || shown.endsWith("`") || spacesBothEnds ? " " : "";
  return `${fence}${pad}${shown}${pad}${fence}`;
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "a", "a and b", "a, b and c". */
export function listOf(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}
