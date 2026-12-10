// The scan: banned constructs in a Lean source, by file class.
//
// CLAIM. If `scanLean` returns no finding for a file, then on Lean 4.36.0 with `Init` and `Std`, as
// Lean itself reads the file:
// - every word Lean reads as a reserved keyword is on the class's allow-list (rules.ts);
// - every attribute and every `set_option` is on its allow-list;
// - no listed tactic name stands where a tactic can stand, and no listed constant is named,
//   outside comments and string text;
// - nothing in the file is lexically ambiguous (rules `lexical`, `ambiguous-token`, `string-brace`).
//
// ASSUMPTIONS. The token table is that of Lean 4.36.0 with Init and Std (lean-tokens.ts); the kit's
// `Factory` library adds no tokens of its own; the file is compiled as its own text, with no options
// or syntax injected by a lakefile (the gate writes the lakefile).
//
// EVIDENCE. tests/lean/scan/ compares the lexer with Lean's parser on every fixture file and with
// Lean's `tokenFn` on 30,000 random samples; tests/scan/token-table.test.ts checks the properties
// of Lean's token table the rules rely on; tests/scan/scan-cheats.test.ts fixes, file by file, what
// the scan finds in the 55 cheats the scouts ran, and names the ones it cannot see.
//
// WHAT IT IS NOT. The scan is the first and cheapest layer, and no verdict rests on it. A scanner
// reads text, and text can be built where no scanner sees it: the scouts showed a macro that
// assembles `sorryAx`, `native_decide` and the kernel-off option from string pieces, with none of
// those words in the file. The scan bans the constructs that make this possible (macros, syntax,
// elaborators, build-time code), but a verdict rests on the audit of the compiled modules (axioms
// by an own term walk, exact types, constant kinds, extension tables) and on the kernel re-check.
// The scan exists so that an honest mistake or a shortcut is named early, in words an agent can act on.
import { readHeader } from "./imports-of.ts";
import { lexLean } from "./lexer.ts";
import type { Token } from "./lexer.ts";
import {
  AFTER_CERTIFICATE_PROOF,
  ALLOWED_ATTRIBUTES,
  ALLOWED_KEYWORDS,
  AUTO_IMPLICIT_OPTION,
  BANNED_NAME_PARTS,
  BANNED_WORDS,
  DECLARATION_KEYWORDS,
  KEYWORD_RULES,
  KIT_ROOT,
  NUMERIC_OPTIONS,
  COMPILER_HELPER_IMPL,
  COMPILER_HELPER_NAMES,
  RESERVED_NAMESPACES,
  TACTIC_KEYWORDS,
  TOOLCHAIN_ROOTS,
  messageFor,
} from "./rules.ts";
import type { RuleId } from "./rules.ts";

/** frozen: Spec.lean, approved by a person. written: an agent's files. generated: certificate files. */
export type FileClass = "frozen" | "written" | "generated";

/** `line` and `column` start at 1; a column counts Unicode characters, so `∀` is one column wide. */
export type ScanFinding = { rule: string; line: number; column: number; text: string; message: string };

const OPENERS: ReadonlySet<string> = new Set(["(", "[", "{", "⟨", "#[", "#v[", "%[", ".(", ".{", "@["]);
const CLOSERS: ReadonlySet<string> = new Set([")", "]", "}", "⟩", "]'"]);
/** Symbols that end a term, so that a dot glued to them is a projection. `·` is not one: it is also a bullet. */
const TERM_ENDERS: ReadonlySet<string> = new Set([")", "]", "}", "⟩", "›"]);
/** Tactic names that are also ordinary words; the message says what to do when the word is a name. */
const WORDS_THAT_MAY_BE_NAMES: ReadonlySet<string> = new Set(["admit", "stop", "impossible", "native"]);

/**
 * How a word stands to a dot glued in front of it.
 * - projection: `(e).name`, `"s".name`, `e |>.name`. Lean reads a raw name; no keyword or tactic can stand here.
 * - leading: `.name`. A constructor or field in a term, but in a tactic block the dot is a bullet and
 *   the word is a tactic (`.sorry` is checked on Lean 4.36.0), so tactic words are still refused.
 */
type DotContext = "none" | "leading" | "projection";

function isSymbol(token: Token | undefined, text: string): boolean {
  return token !== undefined && token.kind === "symbol" && token.text === text;
}

/** The name an identifier or keyword spells, with guillemets removed. */
function nameOf(token: Token): string {
  return token.reserved ? token.text : token.components.join(".");
}

class Scan {
  readonly source: string;
  readonly fileClass: FileClass;
  readonly tokens: readonly Token[];
  readonly findings: ScanFinding[] = [];
  readonly lineStarts: number[] = [0];

  constructor(source: string, fileClass: FileClass, tokens: readonly Token[]) {
    this.source = source;
    this.fileClass = fileClass;
    this.tokens = tokens;
    for (let i = 0; i < source.length; i += 1) if (source.charCodeAt(i) === 0x0a) this.lineStarts.push(i + 1);
  }

  add(rule: RuleId, offset: number, text: string, message?: string): void {
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((this.lineStarts[middle] ?? 0) <= offset) low = middle;
      else high = middle - 1;
    }
    const lineStart = this.lineStarts[low] ?? 0;
    const column = [...this.source.slice(lineStart, offset)].length + 1;
    this.findings.push({ rule, line: low + 1, column, text, message: message ?? messageFor(rule, text, this.fileClass) });
  }

  /** `module`, `prelude` and the imports. A component file may not reach the elaborator's own modules. */
  header(): number {
    const header = readHeader(this.tokens);
    for (const modifier of header.modifiers) this.add("module-system", modifier.start, modifier.text);
    for (const entry of header.imports) {
      const root = entry.module.split(".")[0] ?? "";
      const refused = this.fileClass === "frozen" ? root !== KIT_ROOT : TOOLCHAIN_ROOTS.has(root);
      if (refused) this.add("import", entry.token.start, entry.module);
    }
    return header.end;
  }

  run(): void {
    const headerEnd = this.header();
    for (let i = 0; i < this.tokens.length; i += 1) {
      const token = this.tokens[i];
      if (token === undefined) continue;
      const dot = this.dotContext(i);
      switch (token.kind) {
        case "string":
          // An unescaped brace would be a hole if some parser read the string as interpolated.
          if (token.form === "plain" && token.openBrace) this.add("string-brace", token.start, token.text);
          if (token.value.includes("skipKernelTC")) this.add("kernel-off", token.start, token.text);
          break;
        case "name":
          this.add("quotation", token.start, token.text);
          this.nameParts(token);
          break;
        case "symbol":
          this.symbol(token, i);
          break;
        case "word":
          if (token.reserved) this.keyword(token, i, dot, i < headerEnd);
          else this.identifier(token, dot);
          break;
        default:
          break;
      }
    }
  }

  dotContext(i: number): DotContext {
    const token = this.tokens[i];
    const dot = this.tokens[i - 1];
    if (token === undefined || dot === undefined || dot.kind !== "symbol" || dot.end !== token.start) return "none";
    if (dot.text === "|>.") return "projection";
    if (dot.text !== ".") return "none";
    const before = this.tokens[i - 2];
    if (before === undefined || before.end !== dot.start) return "leading";
    const endsTerm = before.kind === "symbol" ? TERM_ENDERS.has(before.text) : before.kind !== "word";
    return endsTerm ? "projection" : "leading";
  }

  symbol(token: Token, i: number): void {
    const next = this.tokens[i + 1];
    if (token.text.startsWith("`")) {
      this.add("quotation", token.start, token.text);
    } else if (token.text === "@[") {
      if (this.fileClass === "generated") this.add("certificate-shape", token.start, token.text);
      else this.attributes(i + 1);
    } else if (token.text === "(") {
      // `decide (config := ⟨false, true, true, false⟩)` is native evaluation with no banned word in it.
      if (next !== undefined && next.kind === "word" && nameOf(next) === "config" && isSymbol(this.tokens[i + 2], ":=")) {
        this.add("tactic-config", next.start, "(config :=");
      }
    } else if (token.text === "#" && next !== undefined && next.kind === "word" && next.start === token.end) {
      // `5#eval x` is the number 5 followed by a command, so `#` glued to a word is refused even in `5#w`.
      const before = this.tokens[i - 1];
      const literal = before !== undefined && before.kind === "number" && before.end === token.start;
      const advice = literal ? ` For a bit vector of width \`${next.text}\` write \`BitVec.ofNat ${next.text} ${before.text}\`.` : "";
      this.add("hash-command", token.start, `#${next.text}`, messageFor("hash-command", `#${next.text}`, this.fileClass) + advice);
    }
  }

  keyword(token: Token, i: number, dot: DotContext, inHeader: boolean): void {
    const text = token.text;
    // `(x).end`, `.partial`: a reserved word straight after a dot is a field or constructor name,
    // unless the dot may be a tactic bullet and the word starts a tactic.
    if (dot === "projection" || (dot === "leading" && !TACTIC_KEYWORDS.has(text))) return;
    if (text.startsWith("#")) {
      this.add("hash-command", token.start, text);
      return;
    }
    if (text === "import" && !inHeader) {
      this.add("import", token.start, text, "Move this import to the top of the file: Lean reads imports only before the first command.");
    }
    if (!ALLOWED_KEYWORDS[this.fileClass].has(text)) {
      const fallback: RuleId = this.fileClass === "generated" ? "certificate-shape" : "keyword";
      this.add(KEYWORD_RULES.get(text) ?? fallback, token.start, text);
    }
    if (text === "set_option") this.option(token, i);
    if (text === "attribute" && isSymbol(this.tokens[i + 1], "[")) this.attributes(i + 2);
    if (DECLARATION_KEYWORDS.has(text)) this.declaredName(i);
    if (text === "by" && this.fileClass === "generated") this.certificateProof(i);
  }

  identifier(token: Token, dot: DotContext): void {
    this.nameParts(token);
    if (token.components.length !== 1 || dot === "projection") return;
    const word = token.components[0] ?? "";
    // `decide +native`, `(native := true)`, `{ native := true }`: never after a dot.
    const rule = word === "native" ? (dot === "none" ? "native" : undefined) : BANNED_WORDS.get(word);
    if (rule === undefined) return;
    const hint = WORDS_THAT_MAY_BE_NAMES.has(word) ? ` If \`${word}\` is a name of yours, rename it: the scan cannot tell it from the tactic.` : "";
    this.add(rule, token.start, token.text, messageFor(rule, token.text, this.fileClass) + hint);
  }

  nameParts(token: Token): void {
    for (const part of token.components) {
      const rule = BANNED_NAME_PARTS.get(part);
      if (rule !== undefined) this.add(rule, token.start, token.text);
    }
  }

  /** `set_option <name> <value>`, as a command, a term or a tactic, however it is spaced or quoted. */
  option(token: Token, i: number): void {
    const name = this.tokens[i + 1];
    const value = this.tokens[i + 2];
    let text = "set_option";
    let allowed = false;
    if (name !== undefined && name.kind === "word") {
      text += ` ${name.text}`;
      if (value !== undefined) text += ` ${value.text}`;
      const option = nameOf(name);
      if (option === AUTO_IMPLICIT_OPTION) {
        allowed = value !== undefined && value.kind === "word" && !value.quoted && value.text === "false";
      } else if (NUMERIC_OPTIONS.has(option)) {
        allowed = value !== undefined && value.kind === "number" && /^[0-9]+$/.test(value.text);
      }
    }
    if (!allowed) this.add("option", token.start, text);
  }

  /** The attribute names between `[` and its `]`, from the token at `start`. */
  attributes(start: number): void {
    const allowed = ALLOWED_ATTRIBUTES[this.fileClass];
    let depth = 0;
    let expectName = true;
    for (let j = start; j < this.tokens.length; j += 1) {
      const token = this.tokens[j];
      if (token === undefined) return;
      if (token.kind === "symbol") {
        if (depth === 0 && token.text === "]") return;
        if (depth === 0 && token.text === ",") {
          expectName = true;
          continue;
        }
        if (OPENERS.has(token.text)) depth += 1;
        else if (CLOSERS.has(token.text)) depth = Math.max(0, depth - 1);
        // `attribute [-simp] foo` erases an attribute; the name comes after the dash.
        if (expectName && depth === 0 && token.text === "-") continue;
      } else if (expectName && token.kind === "word") {
        if (token.reserved && (token.text === "local" || token.text === "scoped")) continue;
        if (!allowed.has(nameOf(token))) this.add("attribute", token.start, nameOf(token));
        expectName = false;
        continue;
      }
      if (expectName) {
        this.add("attribute", token.start, token.text);
        expectName = false;
      }
    }
  }

  /** The name after `def`, `theorem`, `namespace` and the like may not sit under `Spec` or `Factory`. */
  declaredName(i: number): void {
    let j = i + 1;
    if (this.tokens[i]?.text === "instance" && isSymbol(this.tokens[j], "(")) {
      // `instance (priority := high) name : ...`
      let depth = 0;
      for (; j < this.tokens.length; j += 1) {
        const token = this.tokens[j];
        if (token === undefined || token.kind !== "symbol") continue;
        if (OPENERS.has(token.text)) depth += 1;
        else if (CLOSERS.has(token.text)) depth -= 1;
        if (depth === 0) break;
      }
      j += 1;
    }
    const name = this.tokens[j];
    if (name === undefined || name.kind !== "word" || name.reserved) return;
    const reserved = RESERVED_NAMESPACES[this.fileClass];
    const parts = name.components.flatMap((part) => part.split("."));
    if (parts.some((part) => reserved.has(part))) this.add("reserved-namespace", name.start, name.text);
    if (this.fileClass !== "frozen") {
      const last = parts.at(-1) ?? "";
      const helper = COMPILER_HELPER_NAMES.has(last) || (last === COMPILER_HELPER_IMPL && COMPILER_HELPER_NAMES.has(parts.at(-2) ?? ""));
      if (helper) this.add("compiler-helper", name.start, name.text);
    }
  }

  /** In a certificate, `by` is followed by `decide` or `decide +kernel` and then the proof ends. */
  certificateProof(i: number): void {
    const tactic = this.tokens[i + 1];
    if (tactic === undefined || tactic.kind !== "word" || tactic.reserved || tactic.text !== "decide") {
      const at = tactic ?? this.tokens[i];
      if (at !== undefined) this.add("certificate-shape", at.start, at.text);
      return;
    }
    let j = i + 2;
    const plus = this.tokens[j];
    if (isSymbol(plus, "+")) {
      const flag = this.tokens[j + 1];
      if (flag === undefined || flag.kind !== "word" || flag.text !== "kernel" || plus === undefined || flag.start !== plus.end) {
        const at = flag ?? plus;
        if (at !== undefined) this.add("certificate-shape", at.start, `+${flag?.text ?? ""}`);
        return;
      }
      j += 2;
    }
    const after = this.tokens[j];
    if (after === undefined) return;
    const ends = (after.kind === "symbol" || (after.kind === "word" && after.reserved)) && AFTER_CERTIFICATE_PROOF.has(after.text);
    if (!ends) this.add("certificate-shape", after.start, after.text);
  }
}

function compareFindings(a: ScanFinding, b: ScanFinding): number {
  if (a.line !== b.line) return a.line - b.line;
  if (a.column !== b.column) return a.column - b.column;
  return a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0;
}

/** Every banned construct in `source` for a file of class `fileClass`, sorted by line, then column, then rule. */
export function scanLean(source: string, fileClass: FileClass): ScanFinding[] {
  const lexed = lexLean(source);
  const scan = new Scan(source, fileClass, lexed.tokens);
  for (const problem of lexed.problems) scan.add(problem.rule, problem.offset, problem.text, problem.message);
  scan.run();
  const sorted = scan.findings.sort(compareFindings);
  return sorted.filter((finding, index) => {
    const before = sorted[index - 1];
    return before === undefined || compareFindings(before, finding) !== 0;
  });
}
