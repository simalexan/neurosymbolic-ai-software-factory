// What a model may print into a certificate file. A certificate's shape is fixed byte for byte
// (lean/README.md); the state and event terms are the only text in it that comes from a component's
// own code. This check keeps that text to plain data, so it cannot end a line, open a comment,
// start a tactic or close a bracket of the file around it.
//
// It is a guard for the file's shape, not for its truth. Lean elaborates every term against the
// model's types and recomputes every step; a term that says something false is refused there.

// Letters, digits and name characters; the punctuation of structure instances, lists, pairs,
// anonymous constructors and type ascriptions; a minus for a negative number. No quote marks:
// the library's README rules out String fields.
const ALLOWED = /^[A-Za-z0-9_'.,:=()[\]{}⟨⟩ -]+$/;
const NAME = /^\.?[A-Za-z_][A-Za-z0-9_']*(\.[A-Za-z_][A-Za-z0-9_']*)*$/;
const NUMERAL = /^[0-9]+$/;
const WORD = /[A-Za-z0-9_'.]+/g;

const CLOSER: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}", "⟨": "⟩" };
const CLOSERS: ReadonlySet<string> = new Set(Object.values(CLOSER));

// Lean keywords that the allowed characters could still spell. Plain data needs none of them.
const KEYWORDS: ReadonlySet<string> = new Set(
  (
    "Prop Sort Type abbrev admit at attribute axiom by calc catch class decreasing_by def deriving do else end example exists export extends " +
    "finally for forall from fun have hiding if import in inductive instance let local macro match mut mutual namespace native_decide " +
    "nofun nomatch noncomputable notation opaque open partial private protected renaming return scoped section set_option show sorry " +
    "structure suffices syntax termination_by then theorem try universe unless unsafe using variable where with"
  ).split(" "),
);

/** Why `term` may not be printed into a certificate, or null when it may. */
export function termProblem(term: unknown): string | null {
  if (typeof term !== "string") return "it is not a string";
  if (term === "") return "it is empty";
  if (term !== term.trim()) return "it starts or ends with a space";
  if (!ALLOWED.test(term)) return "it holds a character outside plain data: letters, digits, _ ' . , : = ( ) [ ] { } ⟨ ⟩ - and single spaces on one line";
  if (term.includes("  ")) return "it holds two spaces in a row";
  if (/-(?![0-9])/.test(term)) return "a minus sign must stand directly before a number";

  const open: string[] = [];
  for (let i = 0; i < term.length; i += 1) {
    const char = term[i] ?? "";
    const closer = CLOSER[char];
    if (closer !== undefined) {
      open.push(closer);
    } else if (CLOSERS.has(char)) {
      if (open.pop() !== char) return "its brackets do not match";
      // The term is printed as one argument: `(Factory.Row.mk <state> [...])`. Its first bracket has to close at its end.
      if (open.length === 0 && i < term.length - 1) return "it must be one name, one number or one bracketed group, for example (Model.State.mk true 0)";
    }
  }
  if (open.length > 0) return "its brackets do not match";
  const bracketed = CLOSER[term[0] ?? ""] !== undefined;
  if (!bracketed && !NAME.test(term) && !NUMERAL.test(term)) return "it must be one name, one number or one bracketed group, for example (Model.State.mk true 0)";

  for (const word of term.match(WORD) ?? []) {
    if (KEYWORDS.has(word)) return `it holds the Lean keyword ${word}`;
    // The constant behind `sorry`. A name is not a keyword, so it gets its own line; the scan and the audit refuse it too.
    if (word.split(".").includes("sorryAx")) return "it names sorryAx";
    if (!NAME.test(word) && !NUMERAL.test(word)) return `it holds ${JSON.stringify(word)}, which is neither a name nor a whole number`;
  }
  return null;
}

/**
 * A structure instance on one line: `leanRecord({ pressed: true, rings: 0 })` is
 * `{ pressed := true, rings := 0 }`. Fields keep the order they are written in. A boolean prints
 * as `true` or `false`, a number as a natural number, and a string is taken as a Lean term the
 * caller wrote, for example `Model.Phase.paid`.
 */
export function leanRecord(fields: Readonly<Record<string, string | number | boolean>>): string {
  const parts = Object.entries(fields).map(([name, value]) => {
    if (typeof value === "boolean") return `${name} := ${value ? "true" : "false"}`;
    if (typeof value === "number") {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`leanRecord: ${name} must be a whole number from 0 up`);
      return `${name} := ${value}`;
    }
    return `${name} := ${value}`;
  });
  if (parts.length === 0) throw new RangeError("leanRecord: a record needs at least one field");
  return `{ ${parts.join(", ")} }`;
}
