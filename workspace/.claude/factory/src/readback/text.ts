// What a reading, a breaker finding and a name must look like before they enter a record a person
// approves from: plain text that shows on screen exactly as it is stored. A tab, a control
// character or an invisible character would let the stored text differ from what was shown.
import { hasControlCharacter } from "../component/control-chars.ts";
import { readTextFile } from "../component/read-text.ts";

/** A reading is a few sentences per goal; the limit only stops a wrong file from being recorded. */
export const MAX_READING_CHARS = 8_000;
/** A finding is a Lean file with its theorem, so it gets more room. */
export const MAX_FINDING_CHARS = 32_000;
export const MAX_NAME_CHARS = 100;

/** Null when `text` may be stored, otherwise what is wrong with it, as the tail of a sentence. */
export function textProblem(text: string, maxChars: number): string | null {
  if (text === "") return "is empty";
  if (text !== text.trim()) return "starts or ends with white space";
  if (text.length > maxChars) return `is longer than ${maxChars} characters`;
  if (text.includes("\r")) return "has carriage returns (line ends must be LF)";
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    if (hasControlCharacter(lines[i] ?? "")) return `holds a tab, another control character or an invisible character on line ${i + 1}`;
  }
  return null;
}

/** Null when `name` may be stored as who approved, chose or compared: one short printable line. */
export function nameProblem(name: string): string | null {
  if (name === "") return "is empty";
  if (name !== name.trim()) return "starts or ends with a space";
  if (name.length > MAX_NAME_CHARS) return `is longer than ${MAX_NAME_CHARS} characters`;
  if (hasControlCharacter(name)) return "holds a control character or an invisible character";
  return null;
}

export type TextForRecord =
  | { readonly kind: "text"; readonly text: string }
  /** The file is missing or cannot be read as text: the command could not run. */
  | { readonly kind: "unreadable"; readonly problem: string }
  /** The file was read and its text may not be stored. */
  | { readonly kind: "refused"; readonly problem: string };

/**
 * The text of the file at `path`, with white space at both ends removed, when it may be stored.
 * `label` is what a problem calls the file ("the reading file"); the path is never printed.
 */
export function readTextForRecord(path: string, label: string, maxChars: number): TextForRecord {
  const file = readTextFile(path, label);
  if (file.kind === "absent") return { kind: "unreadable", problem: `${label} does not exist` };
  if (file.kind === "problem") return { kind: "unreadable", problem: file.problem };
  const text = file.text.trim();
  const problem = textProblem(text, maxChars);
  return problem === null ? { kind: "text", text } : { kind: "refused", problem: `${label} ${problem}` };
}
