// What the rows tools read from the text of Spec.lean and Check.lean, before any Lean runs.
//
// NOT A VERDICT. Both readings are guidance for the tools: which goals have a check in
// Check.lean (`Check.ok<N>`), so that the driver asks only those; and whether the flags a person
// will read in a row are named after the fields of Spec's World. A goal whose check is missed here
// gets no row and is blocked until the person approves it without rows or the writer writes the
// check; a check found here that does not compile stops the driver. Lean's verdict on a row never
// depends on these readings: the gate builds every statement from approval.json and factory.json.
import { join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { stripComments } from "../scan/strip-comments.ts";

export const CHECK_FILE = "Check.lean";
export const SPEC_FILE = "Spec.lean";

/** The text of a file of the folder with every comment taken out, or null when it is missing or unreadable. */
function codeOf(dir: string, name: string): string | null {
  const file = readTextFile(join(dir, name), name);
  return file.kind === "text" ? stripComments(file.text) : null;
}

/**
 * The goals Check.lean declares a check for: `def ok<N>` (or `abbrev`) inside `namespace Check`,
 * or `def Check.ok<N>` anywhere. Sorted. Empty when there is no Check.lean.
 */
export function checkedGoalsOfText(code: string): number[] {
  const found = new Set<number>();
  let inCheck = false;
  for (const line of code.split("\n")) {
    const namespace = /^\s*namespace\s+([A-Za-z_][A-Za-z0-9_.']*)\s*$/.exec(line);
    if (namespace !== null) inCheck = namespace[1] === "Check";
    if (/^\s*end\s+Check\s*$/.test(line)) inCheck = false;
    const def = /^\s*(?:@\[[^\]]*\]\s*)?(?:(?:private|protected|noncomputable)\s+)*(?:def|abbrev)\s+(Check\.)?ok([1-9][0-9]{0,5})\b/.exec(line);
    if (def !== null && (inCheck || def[1] === "Check.")) found.add(Number(def[2]));
  }
  return [...found].sort((a, b) => a - b);
}

export function checkedGoals(dir: string): number[] {
  const code = codeOf(dir, CHECK_FILE);
  return code === null ? [] : checkedGoalsOfText(code);
}

/** The field names of `structure World` in Spec.lean, or null when Spec.lean declares no World. */
export function specWorldFieldsOfText(code: string): string[] | null {
  const lines = code.split("\n");
  const start = lines.findIndex((line) => /^\s*structure\s+World\b.*\bwhere\s*$/.test(line));
  if (start < 0) return null;
  const fields: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") continue;
    // The structure ends at the first line that is not indented, or at its `deriving` clause.
    if (!/^\s/.test(line) || /^\s*deriving\b/.test(line)) break;
    const field = /^\s+([A-Za-z_][A-Za-z0-9_']*)\s*:/.exec(line);
    if (field?.[1] !== undefined) fields.push(field[1]);
  }
  return fields;
}

export function specWorldFields(dir: string): string[] | null {
  const code = codeOf(dir, SPEC_FILE);
  return code === null ? null : specWorldFieldsOfText(code);
}

/**
 * Why the flag names a person reads in a row may mislead: each flag must be a field of Spec's
 * World, the structure the person's goals were read back from. Empty when every name is one.
 */
export function flagNameProblems(flagNames: readonly string[], worldFields: readonly string[] | null): string[] {
  const fields = new Set(worldFields ?? []);
  return flagNames
    .filter((name) => !fields.has(name))
    .map((name) => (worldFields === null ? `the flag ${name} of Check.World names no field: Spec.lean declares no structure World` : `the flag ${name} of Check.World is not a field of Spec's World (${worldFields.length === 0 ? "it has none" : worldFields.join(", ")})`));
}
