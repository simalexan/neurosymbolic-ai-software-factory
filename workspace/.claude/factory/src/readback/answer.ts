// The reader's whole answer, split into one reading per goal. The reader answers in one form: one
// block per goal, each opening with the line `Goal <N>`, then one closing line `Gaps: ...` for the
// whole bundle. The closing line belongs to every goal, so it is kept at the end of each reading,
// where `record` reads it (reading-check.ts).
//
// CLAIM. `splitAnswer` succeeds exactly when the text, from its first line that is not blank,
//   - is a run of blocks that each open with a line `Goal <N>`, the numbers being the goals of
//     factory.json in their order, each once;
//   - followed by exactly one line that starts with `Gaps:`, with nothing but blank lines after it.
// Each reading is then its block, without white space at either end, a newline, and that line.
//
// WHAT IT LEAVES OUT. What a block says: a block may say anything, or nothing, below its first
// line. Whether the answer came from a reader that had seen nothing.

export type Reading = { readonly goal: number; readonly text: string };
export type Split = { readonly ok: true; readonly readings: readonly Reading[] } | { readonly ok: false; readonly problem: string };

const HEADER = /^Goal ([0-9]+)$/;

function numbers(list: readonly number[]): string {
  if (list.length === 0) return "none";
  return list.length === 1 ? String(list[0]) : `${list.slice(0, -1).join(", ")} and ${String(list.at(-1))}`;
}

/** The reader's answer as one reading per goal of `goalIds`, or why it is not in the reader's form. Pure. */
export function splitAnswer(text: string, goalIds: readonly number[]): Split {
  const lines = text.split("\n");
  const headers = lines.flatMap((line, index) => {
    const match = HEADER.exec(line);
    return match === null ? [] : [{ index, goal: Number(match[1]) }];
  });
  const first = headers[0];
  if (first === undefined) return { ok: false, problem: "holds no block that opens with a line \"Goal <N>\"" };
  if (lines.slice(0, first.index).some((line) => line.trim() !== "")) return { ok: false, problem: `holds text before its first line "Goal ${first.goal}"` };

  const found = headers.map((header) => header.goal);
  if (found.join(",") !== goalIds.join(",")) {
    return { ok: false, problem: `has blocks for goals ${numbers(found)}, in that order, and factory.json lists goals ${numbers(goalIds)}` };
  }

  const gaps = lines.flatMap((line, index) => (line.startsWith("Gaps:") ? [index] : []));
  const gapsAt = gaps[0];
  const last = headers[headers.length - 1];
  if (gapsAt === undefined || last === undefined) return { ok: false, problem: "has no closing line \"Gaps: ...\"" };
  if (gaps.length > 1) return { ok: false, problem: `has ${gaps.length} lines that start with "Gaps:" and the form has one, at the end` };
  if (gapsAt < last.index) return { ok: false, problem: `has its "Gaps:" line before the block of goal ${last.goal}, and the form has it at the end` };
  if (lines.slice(gapsAt + 1).some((line) => line.trim() !== "")) return { ok: false, problem: "holds text after its closing \"Gaps:\" line" };

  const gapsLine = (lines[gapsAt] ?? "").trim();
  const readings = headers.map((header, at) => {
    const end = headers[at + 1]?.index ?? gapsAt;
    return { goal: header.goal, text: `${lines.slice(header.index, end).join("\n").trim()}\n${gapsLine}` };
  });
  return { ok: true, readings };
}
