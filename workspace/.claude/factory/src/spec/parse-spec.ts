// Reads the comment grammar of Spec.lean from its text: the lines that tie a Lean statement to a
// sentence a person wrote.
//
//   /-- Goal N: <sentence> -/        directly above   def GoalN (h : Handler) : Prop :=
//   /-- Sub-goal N: <sentence> -/    directly above   def SubN (h : Handler) : Prop :=
//   /-- Assumption: <sentence> -/    directly above a structure field, an inductive constructor or a def
//   /-- Bound: <sentence> -/         directly above a field, a constructor, or a def, abbrev, structure or inductive
//
// One physical line each, exactly one space inside the delimiters, N running 1, 2, 3 with no gaps,
// and the four keywords nowhere else in the file.
//
// What this does not show. It reads text, not Lean. A keyword line inside a string literal or a
// commented-out block looks the same here as a real doc comment, and the names in `declaration`
// are what the text suggests (namespace lines, the enclosing structure, the name on the line
// below). So a clean parse says the file follows the grammar; it does not say what Lean compiled.
// The statement that binds is the doc string of the compiled constant, which the auditor reads
// from the .olean with only the frozen modules loaded.
import { sentenceProblem } from "./sentence.ts";

export type SpecLine = {
  /** N for a goal or a sub-goal, null for an assumption or a bound. */
  number: number | null;
  sentence: string;
  /** The 1-based line of the keyword comment. */
  line: number;
  /** The full name of the declaration on the next line, as the text suggests it; null when there is none. */
  declaration: string | null;
};

export type ParsedSpec = { goals: SpecLine[]; subGoals: SpecLine[]; assumptions: SpecLine[]; bounds: SpecLine[]; problems: string[] };

const IDENT = "[A-Za-z_][A-Za-z0-9_']*";
const NAME = `${IDENT}(?:\\.${IDENT})*`;
const NAME_ENDS = "(?=[ :]|$)";

const KEYWORD = /\b(?:Goal [0-9]+|Sub-goal [0-9]+|Assumption|Bound):/g;
const KEYWORD_LINE = /^( *)\/-- (Goal ([1-9][0-9]*)|Sub-goal ([1-9][0-9]*)|Assumption|Bound): (.*) -\/$/;

const FIELD = new RegExp(`^( +)(${IDENT}) (?:[({\\[⦃].* )?:(?: |$)`);
const CONSTRUCTOR = new RegExp(`^( *)\\| (${IDENT})${NAME_ENDS}`);
const DEF = new RegExp(`^def (${NAME})${NAME_ENDS}`);
const BOUND_DECLARATION = new RegExp(`^(?:def|abbrev|structure|inductive) (${NAME})${NAME_ENDS}`);
const NUMBERED_DEF = /^def (Goal|Sub)([1-9][0-9]*)(?![A-Za-z0-9_'.])/;

const NAMESPACE = new RegExp(`^namespace (${NAME})\\s*$`);
const SECTION = new RegExp(`^(?:[a-z]+ )*section(?: ${NAME})?\\s*$`);
const MUTUAL = /^mutual\s*$/;
const END = new RegExp(`^end(?: ${NAME})?\\s*$`);
const PARENT = new RegExp(`^(?:@\\[[^\\]]*\\] )?(?:(?:private|protected|public|noncomputable|unsafe) )*(?:class inductive|structure|inductive|class) (${NAME})${NAME_ENDS}`);

type Kind = "Goal" | "Sub-goal" | "Assumption" | "Bound";

function numberingProblems(kind: "Goal" | "Sub-goal", lines: readonly SpecLine[], problems: string[]): void {
  const firstAt = new Map<number, number>();
  for (const entry of lines) {
    const n = entry.number ?? 0;
    const first = firstAt.get(n);
    if (first === undefined) firstAt.set(n, entry.line);
    else problems.push(`line ${entry.line}: "${kind} ${n}:" appears twice (first at line ${first})`);
  }
  const numbers = lines.map((entry) => entry.number);
  if (numbers.some((n, index) => n !== index + 1)) problems.push(`"${kind} N:" lines must be numbered 1, 2, 3 in order with no gaps; found ${numbers.join(", ")}`);
}

function repeatProblems(kind: "Assumption" | "Bound", lines: readonly SpecLine[], problems: string[]): void {
  const firstAt = new Map<string, number>();
  for (const entry of lines) {
    const first = firstAt.get(entry.sentence);
    if (first === undefined) firstAt.set(entry.sentence, entry.line);
    else problems.push(`line ${entry.line}: this "${kind}:" sentence repeats line ${first}`);
  }
}

/**
 * The keyword lines of a Spec.lean source, in file order, and every way the file departs from the
 * grammar. Problem lines start with "line N:" where they have a line. A list can hold an entry
 * that also has a problem (for example a line with no declaration below it), so use the lists
 * only when `problems` is empty.
 */
export function parseSpec(source: string): ParsedSpec {
  const out: ParsedSpec = { goals: [], subGoals: [], assumptions: [], bounds: [], problems: [] };
  let text = source;
  if (text.includes("\r")) {
    out.problems.push("the file has carriage returns (line ends must be LF)");
    text = text.replaceAll("\r", "");
  }
  const lines = text.split("\n");
  // Open namespaces, sections and mutual blocks, innermost last; only namespaces add to a name.
  const scopes: { namespace: string | null }[] = [];
  let parent = "";
  const paired = new Set<number>();

  const qualified = (...parts: string[]): string => [...scopes.flatMap((scope) => (scope.namespace === null ? [] : [scope.namespace])), ...parts].join(".");

  lines.forEach((line, index) => {
    const namespace = NAMESPACE.exec(line);
    if (namespace !== null) scopes.push({ namespace: namespace[1] ?? null });
    else if (SECTION.test(line) || MUTUAL.test(line)) scopes.push({ namespace: null });
    else if (END.test(line)) scopes.pop();

    const opensParent = PARENT.exec(line);
    if (opensParent !== null) parent = opensParent[1] ?? "";
    else if (/^\S/.test(line) && !line.startsWith("/--") && !line.startsWith("|")) parent = "";

    const hits = line.match(KEYWORD) ?? [];
    const firstHit = hits[0];
    if (firstHit === undefined) return;
    const at = `line ${index + 1}`;
    const match = KEYWORD_LINE.exec(line);
    if (match === null) {
      out.problems.push(`${at}: "${firstHit}" is not written as a one-line doc comment "/-- ${firstHit} <sentence> -/"`);
      return;
    }
    if (hits.length > 1) {
      out.problems.push(`${at}: the line holds more than one keyword (${hits.join(" ")})`);
      return;
    }
    const indent = match[1] ?? "";
    const sentence = match[5] ?? "";
    const kind: Kind = match[3] !== undefined ? "Goal" : match[4] !== undefined ? "Sub-goal" : match[2] === "Assumption" ? "Assumption" : "Bound";
    const sentenceIsBad = sentenceProblem(sentence);
    if (sentenceIsBad !== null) {
      out.problems.push(`${at}: ${sentenceIsBad}`);
      return;
    }
    const next = lines[index + 1] ?? "";

    if (kind === "Goal" || kind === "Sub-goal") {
      const number = Number(kind === "Goal" ? match[3] : match[4]);
      const constant = `${kind === "Goal" ? "Goal" : "Sub"}${number}`;
      const header = `def ${constant} (h : Handler) : Prop :=`;
      const isAbove = indent === "" && (next === header || next.startsWith(`${header} `));
      if (isAbove) paired.add(index + 1);
      else out.problems.push(`${at}: "${kind} ${number}:" must be directly above "${header}", both starting the line`);
      (kind === "Goal" ? out.goals : out.subGoals).push({ number, sentence, line: index + 1, declaration: isAbove ? qualified(constant) : null });
      return;
    }

    let declaration: string | null = null;
    const field = FIELD.exec(next);
    const ctor = CONSTRUCTOR.exec(next);
    const topLevel = (kind === "Assumption" ? DEF : BOUND_DECLARATION).exec(next);
    if (field !== null && field[1] === indent && parent !== "") declaration = qualified(parent, field[2] ?? "");
    else if (ctor !== null && ctor[1] === indent && parent !== "") declaration = qualified(parent, ctor[2] ?? "");
    else if (topLevel !== null && indent === "") declaration = qualified(topLevel[1] ?? "");
    if (declaration === null) {
      const allowed = kind === "Assumption" ? "a structure field, an inductive constructor or a def" : "a structure field, an inductive constructor, or a def, abbrev, structure or inductive";
      out.problems.push(`${at}: "${kind}:" must be directly above ${allowed}, with the same indentation`);
    }
    (kind === "Assumption" ? out.assumptions : out.bounds).push({ number: null, sentence, line: index + 1, declaration });
  });

  lines.forEach((line, index) => {
    const numbered = NUMBERED_DEF.exec(line);
    if (numbered !== null && !paired.has(index)) {
      const keyword = numbered[1] === "Goal" ? "Goal" : "Sub-goal";
      out.problems.push(`line ${index + 1}: def ${numbered[1]}${numbered[2]} has no "${keyword} ${numbered[2]}:" line directly above it`);
    }
  });

  if (out.goals.length === 0) out.problems.push('no "Goal N:" line found');
  numberingProblems("Goal", out.goals, out.problems);
  numberingProblems("Sub-goal", out.subGoals, out.problems);
  repeatProblems("Assumption", out.assumptions, out.problems);
  repeatProblems("Bound", out.bounds, out.problems);
  return out;
}
