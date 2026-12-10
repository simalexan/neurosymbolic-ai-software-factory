// What a reader's block says about itself that rules out `same`. A reader that could not read a
// goal, that suspects the goal is empty, or that could not see a name the goal is stated with has
// not shown that the Lean says what the sentence says, so `record` refuses to file it as `same`.
// The other comparisons stay open: they hand the pair to the person.
//
// CLAIM. `whySameIsRefused` returns a reason exactly when the reading
//   - has a line that starts `Guarantees: not readable`, or
//   - has a line that starts `Empty: suspected`, or
//   - has a `Gaps:` line naming a name that goal N uses: the name, or a dotted name it ends with,
//     stands in the declaration of `GoalN` in Spec.lean or in a declaration that declaration
//     reaches through the names it uses.
// The letters of `Guarantees`, `Empty` and `suspected` are compared without regard to case.
//
// WHAT IT LEAVES OUT. A gap name that the goal's declarations do not spell is not tied to the goal
// and blocks nothing here; nor does a name the reader wrote in prose outside its `Gaps:` line. The
// reach is read from the names, not from Lean: a declaration is reached when its last name part is
// any part of a name the reaching declaration uses, which reaches more than Lean would, never less.
import { lexLean, type Token } from "../scan/lexer.ts";

const NOT_READABLE = /^guarantees:\s*not readable/im;
const SUSPECTED = /^empty:\s*suspected/im;
const GAPS_LINE = /^Gaps:(.*)$/gm;

/** A name as the reader may write it: dotted parts of letters, digits, `_`, `'`, `!` and `?`. */
const NAME = /^[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*$/u;

/** The names a reading lists under `Gaps:`; [] for `none`. Pure. */
export function gapNames(reading: string): string[] {
  const names: string[] = [];
  for (const match of reading.matchAll(GAPS_LINE)) {
    const rest = (match[1] ?? "").trim();
    const spans = [...rest.matchAll(/`([^`]+)`/g)].map((span) => (span[1] ?? "").trim());
    const candidates = spans.length > 0 ? spans : rest.split(/[,;]/).map((item) => (item.trim().split(/\s+/)[0] ?? "").replace(/^[("'[]+|[)"'\].:]+$/g, ""));
    for (const name of candidates) if (NAME.test(name) && name.toLowerCase() !== "none" && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Keywords that open a declaration, and keywords that end one without opening another. */
const OPENS = new Set(["def", "abbrev", "theorem", "lemma", "structure", "inductive", "class", "instance", "axiom", "opaque", "example"]);
const ENDS = new Set(["namespace", "end", "section", "open", "set_option", "attribute", "variable", "universe", "@["]);

type Declaration = { readonly name: string; readonly last: string; readonly uses: readonly string[] };

function nameOf(token: Token): string {
  return token.components.join(".");
}

function isIdentifier(token: Token | undefined): token is Token {
  return token !== undefined && token.kind === "word" && !token.reserved;
}

/** The declarations of a Lean file, each with the identifiers its text uses, in file order. Comments are not read. */
function declarations(specText: string): Declaration[] {
  const out: Declaration[] = [];
  let open: { name: string; uses: string[] } | null = null;
  const close = (): void => {
    if (open !== null) out.push({ name: open.name, last: open.name.split(".").at(-1) ?? "", uses: open.uses });
    open = null;
  };
  const tokens = lexLean(specText).tokens;
  tokens.forEach((token, index) => {
    if (token.reserved && OPENS.has(token.text)) {
      close();
      const next = tokens[index + 1];
      open = { name: isIdentifier(next) ? nameOf(next) : "", uses: [] };
      return;
    }
    if (token.reserved && ENDS.has(token.text)) {
      close();
      return;
    }
    if (open !== null && isIdentifier(token)) open.uses.push(nameOf(token));
  });
  close();
  return out;
}

/** Whether a name used in the Lean and a name the reader listed are one name, one written shorter than the other. */
function sameName(used: string, listed: string): boolean {
  return used === listed || used.endsWith(`.${listed}`) || listed.endsWith(`.${used}`);
}

/** Whether goal `goal` of this Spec.lean uses `name`, in its own declaration or in one it reaches. Pure. */
export function goalUses(specText: string, goal: number, name: string): boolean {
  const all = declarations(specText);
  const start = all.filter((entry) => entry.last === `Goal${goal}`);
  const seen = new Set<Declaration>(start);
  const queue = [...start];
  for (let declaration = queue.shift(); declaration !== undefined; declaration = queue.shift()) {
    for (const used of declaration.uses) {
      if (sameName(used, name)) return true;
      const parts = used.split(".");
      for (const other of all) {
        if (!seen.has(other) && other.last !== "" && parts.includes(other.last)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
  }
  return false;
}

export type SameRefused = { readonly fact: string; readonly what: string };

function listed(names: readonly string[]): string {
  return names.length === 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** Why this reading of goal `goal` may not be recorded as `same`, or null when nothing in it says so. Pure. */
export function whySameIsRefused(reading: string, specText: string, goal: number): SameRefused | null {
  if (NOT_READABLE.test(reading)) {
    return { fact: `the reading of goal ${goal} says "not readable"`, what: `records goal ${goal} as narrower, different or empty, and the person picks` };
  }
  if (SUSPECTED.test(reading)) {
    return { fact: `the reading of goal ${goal} says "Empty: suspected"`, what: `records goal ${goal} as different and gives that line to the breaker as a lead; empty once a finding shows it` };
  }
  const used = gapNames(reading).filter((name) => goalUses(specText, goal, name));
  if (used.length > 0) {
    return { fact: `the reading of goal ${goal} lists under Gaps: ${listed(used)}, ${used.length === 1 ? "a name" : "names"} goal ${goal} uses`, what: `records goal ${goal} as narrower or different, and the person picks` };
  }
  return null;
}
