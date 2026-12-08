// A lexer that reads a Lean file the way Lean 4.36.0 does: it follows `whitespace`, `tokenFnAux`,
// `identFnAux`, the string, char, number and comment functions of Lean/Parser/Basic.lean and
// `interpolatedStrFn` of Lean/Parser/StrInterpolation.lean step by step, with Lean's own token table.
//
// Why so literal: a scanner that disagrees with Lean about one comment or one string boundary can be
// made to read code as a comment. Where the right reading depends on something a lexer cannot know
// (which scoped notations are open, whether a parser treats a string as interpolated), this module
// reports a problem instead of guessing. tests/lean/scan/ compares it with Lean's parser on real files.
//
// What it does not model: syntax a file declares for itself (`notation`, `macro`, `syntax`). The scan
// bans those, so a file that passes the scan has none.
import { ID_BEGIN_ESCAPE, isDigit, isHexDigit, isIdFirst, isIdRest, isWhitespace } from "./chars.ts";
import { LEAN_TOKENS } from "./lean-tokens.ts";

export type TokenKind = "word" | "symbol" | "number" | "string" | "char" | "name";
export type StringForm = "plain" | "raw" | "interpolated";

export type Token = {
  readonly kind: TokenKind;
  /** Offsets into the source, in UTF-16 units; `text` is `source.slice(start, end)`. */
  readonly start: number;
  readonly end: number;
  readonly text: string;
  /** True when Lean reads the text as a token of its table (a keyword or a symbol), false for an identifier. */
  readonly reserved: boolean;
  /** Identifiers and name literals: the name's components with the guillemets removed. */
  readonly components: readonly string[];
  /** Identifiers: true when a component was written between guillemets. */
  readonly quoted: boolean;
  /** String and char literals: the value after escapes and gaps. For an interpolated string, of this piece. */
  readonly value: string;
  readonly form: StringForm | null;
  /** A plain string that holds an unescaped `{`: it would have holes if a parser read it as interpolated. */
  readonly openBrace: boolean;
};

export type CommentKind = "line" | "block" | "doc";
export type Comment = { readonly kind: CommentKind; readonly start: number; readonly end: number };

export type LexProblemRule = "lexical" | "ambiguous-token";
export type LexProblem = {
  readonly rule: LexProblemRule;
  readonly offset: number;
  readonly text: string;
  readonly message: string;
};

export type LexResult = {
  readonly tokens: readonly Token[];
  readonly comments: readonly Comment[];
  readonly problems: readonly LexProblem[];
};

const TOKENS_BY_FIRST_UNIT: ReadonlyMap<number, readonly string[]> = (() => {
  const map = new Map<number, string[]>();
  for (const token of LEAN_TOKENS) {
    const first = token.charCodeAt(0);
    const list = map.get(first);
    if (list === undefined) map.set(first, [token]);
    else list.push(token);
  }
  for (const list of map.values()) list.sort((a, b) => b.length - a.length);
  return map;
})();

/** The longest token of Lean's table that the source starts with at `at` (`TokenTable.matchPrefix`). */
export function longestToken(source: string, at: number): string | null {
  const candidates = TOKENS_BY_FIRST_UNIT.get(source.charCodeAt(at));
  if (candidates === undefined) return null;
  for (const candidate of candidates) if (source.startsWith(candidate, at)) return candidate;
  return null;
}

/**
 * True for the tokens that read as words: keywords such as `theorem`, `s!`, `type_of%`, and the
 * commands that start with `#`. The rest (`:=`, `@[`, `#[`, `` `( ``) are symbols.
 */
export function isWordToken(token: string): boolean {
  return /^[A-Za-z]/.test(token) || /^#[A-Za-z_][A-Za-z0-9_]*[!?]?$/.test(token);
}

// Tokens that exist only while a scoped notation is open, and that would move a string or a word
// boundary: `x#'h` inside `open BitVec`, `a ~mb` inside a hash map namespace. A lexer cannot know
// what is open, so these spellings are refused. tests/scan/token-table.test.ts shows the list is complete.
export const AMBIGUOUS_SCOPED_TOKENS: readonly string[] = ["#'", "~m"];

const QUOTE = 0x22;
const APOSTROPHE = 0x27;
const BACKSLASH = 0x5c;
const BACKTICK = 0x60;
const MINUS = 0x2d;
const SLASH = 0x2f;
const BANG = 0x21;
const HASH = 0x23;
const DOT = 0x2e;
const UNDERSCORE = 0x5f;
const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const LOWER_R = 0x72;
const ZERO = 0x30;

const SIMPLE_ESCAPES: ReadonlyMap<number, string> = new Map([
  [BACKSLASH, "\\"],
  [QUOTE, '"'],
  [APOSTROPHE, "'"],
  [0x72, "\r"],
  [0x6e, "\n"],
  [0x74, "\t"],
]);

type Identifier = { readonly end: number; readonly components: readonly string[]; readonly quoted: boolean };

// A certificate for 20,000 states is close to a million tokens, most of them symbols and numbers:
// they share one empty list instead of holding one each.
const NO_COMPONENTS: readonly string[] = Object.freeze([]);

class Lexer {
  readonly source: string;
  readonly length: number;
  readonly tokens: Token[] = [];
  readonly comments: Comment[] = [];
  readonly problems: LexProblem[] = [];
  position = 0;

  constructor(source: string) {
    this.source = source;
    this.length = source.length;
  }

  /** Reads code to the end of the input, or inside a hole up to the `}` that closes it (true when it did). */
  code(inHole: boolean): boolean {
    let depth = 0;
    for (;;) {
      this.whitespace();
      if (this.position >= this.length) return false;
      if (inHole && depth === 0 && this.unit(this.position) === CLOSE_BRACE) return true;
      const token = this.token();
      if (inHole && token !== null && token.kind === "symbol") {
        if (token.text === "{" || token.text === ".{") depth += 1;
        else if (token.text === "}") depth -= 1;
      }
    }
  }

  private unit(at: number): number {
    return at < this.length ? this.source.charCodeAt(at) : -1;
  }

  private point(at: number): number {
    return at < this.length ? (this.source.codePointAt(at) ?? -1) : -1;
  }

  private widthAt(at: number): number {
    return this.point(at) > 0xffff ? 2 : 1;
  }

  private problem(rule: LexProblemRule, offset: number, end: number, message: string): void {
    this.problems.push({ rule, offset, text: this.source.slice(offset, Math.min(end, offset + 40)), message });
  }

  private push(kind: TokenKind, start: number, end: number, extra: Partial<Token> = {}): Token {
    const token: Token = {
      kind,
      start,
      end,
      text: this.source.slice(start, end),
      reserved: false,
      components: NO_COMPONENTS,
      quoted: false,
      value: "",
      form: null,
      openBrace: false,
      ...extra,
    };
    this.tokens.push(token);
    this.position = end;
    return token;
  }

  /** Lean's `whitespace`: the four whitespace characters, `--` to the end of the line, and `/- -/`. */
  private whitespace(): void {
    for (;;) {
      const c = this.unit(this.position);
      if (isWhitespace(c)) {
        this.position += 1;
      } else if (c === MINUS && this.unit(this.position + 1) === MINUS) {
        const newline = this.source.indexOf("\n", this.position);
        const end = newline < 0 ? this.length : newline;
        this.comments.push({ kind: "line", start: this.position, end });
        this.position = end;
      } else if (c === SLASH && this.unit(this.position + 1) === MINUS) {
        const third = this.unit(this.position + 2);
        // `/--` and `/-!` are tokens, read by `token`.
        if (third === MINUS || third === BANG) return;
        // Lean steps over the character after `/-` without looking at it, so `/-/-/` is a whole comment.
        const body = this.position + 2 + (third === -1 ? 0 : this.widthAt(this.position + 2));
        this.blockComment("block", this.position, body);
      } else {
        return;
      }
    }
  }

  /** Lean's `finishCommentBlock`, started at nesting 1. */
  private blockComment(kind: CommentKind, start: number, body: number): void {
    let nesting = 1;
    let i = body;
    let end = -1;
    while (i < this.length) {
      const c = this.unit(i);
      i += 1;
      if (c === MINUS && this.unit(i) === SLASH) {
        i += 1;
        nesting -= 1;
        if (nesting === 0) {
          end = i;
          break;
        }
      } else if (c === SLASH && this.unit(i) === MINUS) {
        i += 1;
        nesting += 1;
      }
    }
    if (end < 0) {
      this.problem("lexical", start, start + 3, "Close this comment with `-/`: the rest of the file is inside it.");
      end = this.length;
    }
    this.comments.push({ kind, start, end });
    this.position = end;
  }

  /** Lean's `tokenFnAux`. Returns the token it read, or null for a doc comment. */
  private token(): Token | null {
    const start = this.position;
    const c = this.unit(start);
    const previous = this.tokens.at(-1);
    const glued = previous !== undefined && previous.end === start && previous.kind === "symbol";
    // After `e.` and `e |>.` Lean reads a field index or a raw identifier, not a token.
    const afterDot = glued && (previous.text === "." || previous.text === "|>.");

    if (c === QUOTE) return this.plainString(start);
    if (c === APOSTROPHE && this.unit(start + 1) !== APOSTROPHE) {
      const literal = this.charLiteral(start);
      if (literal !== null) return literal;
      return this.push("symbol", start, start + 1);
    }
    if (isDigit(c)) return afterDot && c !== ZERO ? this.fieldIndex(start) : this.number(start);
    if (afterDot) {
      const field = this.fieldName(start);
      if (field !== null) return field;
    }
    if (c === BACKTICK) {
      // The second backquote of ``name is read as a bare character, then the name as an identifier.
      if (glued && previous.text === "`") return this.push("symbol", start, start + 1, { reserved: true });
      const next = this.point(start + 1);
      if (isIdFirst(next) || next === ID_BEGIN_ESCAPE) {
        const name = this.identifier(start + 1);
        if (name !== null) return this.push("name", start, name.end, { components: name.components, quoted: name.quoted });
      }
    }
    if (c === LOWER_R && this.rawStringStart(start + 1)) return this.rawString(start);
    return this.identifierOrToken(start);
  }

  /**
   * The name straight after a dot. In `e.name` and `.name` Lean reads a raw identifier: keywords are
   * field names there, `s!` starts no interpolation and `r"` no raw string. The one other reading is
   * a tactic bullet written as a dot (`.sorry`), where the word is a tactic; `reserved` is kept so the
   * rules can still see a keyword there.
   */
  private fieldName(start: number): Token | null {
    const name = this.identifier(start);
    if (name === null) return null;
    if (this.unit(start) === LOWER_R && this.rawStringStart(start + 1)) {
      this.problem("ambiguous-token", start, start + 2, "Put a space or parentheses between the dot and `r\"`: it reads as a field named `r` or as a raw string.");
    }
    const token = longestToken(this.source, start);
    const reserved = token !== null && token.length === name.end - start;
    return this.push("word", start, name.end, { reserved, components: name.components, quoted: name.quoted });
  }

  /** Lean's `identFnAux` with `mkIdResult`: the whole name is read first, then compared with the longest token. */
  private identifierOrToken(start: number): Token | null {
    for (const ambiguous of AMBIGUOUS_SCOPED_TOKENS) {
      if (this.source.startsWith(ambiguous, start)) {
        this.problem("ambiguous-token", start, start + ambiguous.length, `Put a space inside \`${ambiguous}\` or write the function's name: this spelling is a token only while a scoped notation is open.`);
      }
    }
    const name = this.identifier(start);
    const token = longestToken(this.source, start);
    if (name !== null && (token === null || token.length < name.end - start)) {
      return this.push("word", start, name.end, { components: name.components, quoted: name.quoted });
    }
    if (token === null) {
      // No token and no name: Lean stops with an error here. Step over one character and go on reading.
      return this.push("symbol", start, start + this.widthAt(start));
    }
    if (token === "/--" || token === "/-!") {
      this.blockComment("doc", start, start + 3);
      return null;
    }
    const pushed = this.push(isWordToken(token) ? "word" : "symbol", start, start + token.length, { reserved: true });
    if (token === "s!" || token === "f!") {
      this.whitespace();
      if (this.unit(this.position) === QUOTE) this.interpolatedString(this.position);
    }
    return pushed;
  }

  /** A dotted name with optional guillemet parts, or null when no name starts here. */
  private identifier(start: number): Identifier | null {
    const components: string[] = [];
    let quoted = false;
    let i = start;
    for (;;) {
      const c = this.point(i);
      if (c === ID_BEGIN_ESCAPE) {
        const close = this.source.indexOf("»", i + 1);
        if (close < 0) {
          this.problem("lexical", i, i + 1, "Close this `«` with `»`: the rest of the file is inside the name.");
          components.push(this.source.slice(i + 1));
          return { end: this.length, components, quoted: true };
        }
        components.push(this.source.slice(i + 1, close));
        quoted = true;
        i = close + 1;
      } else if (isIdFirst(c)) {
        const from = i;
        i += this.widthAt(i);
        while (isIdRest(this.point(i))) i += this.widthAt(i);
        components.push(this.source.slice(from, i));
      } else {
        return null;
      }
      const next = this.point(i + 1);
      if (this.unit(i) === DOT && (isIdFirst(next) || next === ID_BEGIN_ESCAPE)) i += 1;
      else break;
    }
    return { end: i, components, quoted };
  }

  /** Lean's `quotedCharCoreFn`, called just after a backslash. Returns where reading goes on and the value. */
  private escape(at: number, interpolated: boolean, inString: boolean): { end: number; value: string } {
    const c = this.unit(at);
    if (c === -1) {
      this.problem("lexical", at - 1, at, "Finish the escape after this backslash.");
      return { end: at, value: "" };
    }
    const simple = SIMPLE_ESCAPES.get(c);
    if (simple !== undefined) return { end: at + 1, value: simple };
    if (interpolated && c === OPEN_BRACE) return { end: at + 1, value: "{" };
    if (c === 0x78 || c === 0x75) {
      const digits = c === 0x78 ? 2 : 4;
      for (let k = 1; k <= digits; k += 1) {
        if (!isHexDigit(this.unit(at + k))) {
          this.problem("lexical", at - 1, at + k, `Write ${digits} hexadecimal digits after \`\\${String.fromCharCode(c)}\`.`);
          return { end: at + k, value: "" };
        }
      }
      const code = Number.parseInt(this.source.slice(at + 1, at + 1 + digits), 16);
      return { end: at + 1 + digits, value: String.fromCharCode(code) };
    }
    const crlf = c === CARRIAGE_RETURN && this.unit(at + 1) === NEWLINE;
    if (inString && (c === NEWLINE || crlf)) {
      // A string gap: the newline and the indentation of the next line are not part of the string.
      let i = at + (crlf ? 2 : 1);
      while (isWhitespace(this.unit(i))) {
        if (this.unit(i) === NEWLINE) {
          this.problem("lexical", at - 1, at, "Keep a string gap to one line break: Lean rejects a second newline after the backslash.");
        }
        i += 1;
      }
      return { end: i, value: "" };
    }
    const shown = this.source.slice(at - 1, at + this.widthAt(at));
    const advice = c === OPEN_BRACE ? "write `\\x7b` for a brace in a plain string" : "use one of \\\\ \\\" \\' \\n \\t \\r \\xHH \\uHHHH";
    this.problem("lexical", at - 1, at + 1, `Replace the escape \`${shown}\`: ${advice}.`);
    return { end: at, value: "" };
  }

  /** Lean's `strLitFnAux`. */
  private plainString(start: number): Token {
    let i = start + 1;
    let value = "";
    let openBrace = false;
    for (;;) {
      const c = this.unit(i);
      if (c === -1) {
        this.problem("lexical", start, start + 1, "Close this string with `\"`: the rest of the file is inside it.");
        break;
      }
      if (c === QUOTE) {
        i += 1;
        break;
      }
      if (c === BACKSLASH) {
        const escaped = this.escape(i + 1, false, true);
        value += escaped.value;
        i = escaped.end;
        continue;
      }
      if (c === OPEN_BRACE) openBrace = true;
      value += this.source[i];
      i += 1;
    }
    return this.push("string", start, i, { value, form: "plain", openBrace });
  }

  /** Lean's `interpolatedStrFn`: the text between the holes is string, each hole is code up to its `}`. */
  private interpolatedString(start: number): void {
    let pieceStart = start;
    let i = start + 1;
    let value = "";
    for (;;) {
      const c = this.unit(i);
      if (c === -1) {
        this.problem("lexical", start, start + 1, "Close this interpolated string with `\"`: the rest of the file is inside it.");
        this.push("string", pieceStart, i, { value, form: "interpolated" });
        return;
      }
      if (c === QUOTE) {
        this.push("string", pieceStart, i + 1, { value, form: "interpolated" });
        return;
      }
      if (c === BACKSLASH) {
        const escaped = this.escape(i + 1, true, true);
        value += escaped.value;
        i = escaped.end;
        continue;
      }
      if (c === OPEN_BRACE) {
        this.push("string", pieceStart, i + 1, { value, form: "interpolated" });
        if (!this.code(true)) {
          this.problem("lexical", i, i + 1, "Close this `{` with `}`: the rest of the file is inside the interpolation.");
          return;
        }
        pieceStart = this.position;
        i = this.position + 1;
        value = "";
        continue;
      }
      value += this.source[i];
      i += 1;
    }
  }

  /** Lean's `isRawStrLitStart`: `#`s, then a double quote. */
  private rawStringStart(at: number): boolean {
    let i = at;
    while (this.unit(i) === HASH) i += 1;
    return this.unit(i) === QUOTE;
  }

  /** Lean's `rawStrLitFnAux`: no escapes; it ends at a quote followed by as many `#` as it began with. */
  private rawString(start: number): Token {
    let i = start + 1;
    let hashes = 0;
    while (this.unit(i) === HASH) {
      hashes += 1;
      i += 1;
    }
    i += 1;
    const body = i;
    for (;;) {
      const c = this.unit(i);
      if (c === -1) {
        this.problem("lexical", start, start + 2, "Close this raw string: the rest of the file is inside it.");
        return this.push("string", start, i, { value: this.source.slice(body, i), form: "raw" });
      }
      i += 1;
      if (c !== QUOTE) continue;
      let closing = 0;
      while (closing < hashes && this.unit(i + closing) === HASH) closing += 1;
      if (closing === hashes) {
        return this.push("string", start, i + hashes, { value: this.source.slice(body, i - 1), form: "raw" });
      }
    }
  }

  /** Lean's `charLitFnAux`. Null when the text is no char literal (Lean stops with an error there). */
  private charLiteral(start: number): Token | null {
    let i = start + 1;
    let value = "";
    const c = this.unit(i);
    if (c === BACKSLASH) {
      const escaped = this.escape(i + 1, false, false);
      value = escaped.value;
      i = escaped.end;
    } else if (c === CARRIAGE_RETURN && this.unit(i + 1) === NEWLINE) {
      // Lean turns CRLF into LF before it reads the file, so this is the one character `\n`.
      value = "\n";
      i += 2;
    } else if (c !== -1) {
      const width = this.widthAt(i);
      value = this.source.slice(i, i + width);
      i += width;
    }
    if (this.unit(i) !== APOSTROPHE) {
      this.problem("lexical", start, start + 1, "Close this character literal with `'`, or remove the stray `'`.");
      return null;
    }
    return this.push("char", start, i + 1, { value });
  }

  /** Lean's `takeDigitsFn`: digits with `_` separators; a `_` must be followed by a digit. */
  private digits(from: number, accepts: (c: number) => boolean, needDigit: boolean): number {
    let i = from;
    let need = needDigit;
    for (;;) {
      const c = this.unit(i);
      if (c === UNDERSCORE) need = true;
      else if (accepts(c)) need = false;
      else break;
      i += 1;
    }
    if (need) this.problem("lexical", from, i + 1, "Put a digit here: Lean rejects this numeral.");
    return i;
  }

  /** Lean's `numberFnAux` and `decimalNumberFn`. */
  private number(start: number): Token {
    const second = this.unit(start + 1);
    if (this.unit(start) === ZERO) {
      if (second === 0x62 || second === 0x42) return this.push("number", start, this.digits(start + 2, (c) => c === 0x30 || c === 0x31, true));
      if (second === 0x6f || second === 0x4f) return this.push("number", start, this.digits(start + 2, (c) => c >= 0x30 && c <= 0x37, true));
      if (second === 0x78 || second === 0x58) return this.push("number", start, this.digits(start + 2, isHexDigit, true));
    }
    let i = this.digits(start + 1, isDigit, false);
    let c = this.unit(i);
    if (c === DOT && this.unit(i + 1) === DOT) return this.push("number", start, i);
    if (c !== DOT && c !== 0x65 && c !== 0x45) return this.push("number", start, i);
    let bareDot = false;
    if (c === DOT) {
      if (isDigit(this.unit(i + 1))) {
        i = this.digits(i + 1, isDigit, false);
      } else {
        i += 1;
        bareDot = true;
      }
    }
    c = this.unit(i);
    if (c === 0x65 || c === 0x45) {
      let j = i + 1;
      if (this.unit(j) === MINUS || this.unit(j) === 0x2b) j += 1;
      if (isDigit(this.unit(j))) i = this.digits(j, isDigit, false);
      else this.problem("lexical", start, i + 1, "Put a space after this number: Lean reads the `e` as an exponent with no digits.");
    } else if (bareDot && (isIdFirst(this.point(i)) || this.point(i) === ID_BEGIN_ESCAPE)) {
      this.problem("lexical", start, i, "Put the number in parentheses before the dot: Lean rejects a name straight after a decimal point.");
    }
    return this.push("number", start, i);
  }

  /** Lean's `fieldIdxFn`: plain digits, so `h.1.elim` is a projection and no decimal number. */
  private fieldIndex(start: number): Token {
    let i = start + 1;
    while (isDigit(this.unit(i))) i += 1;
    return this.push("number", start, i);
  }
}

/** Splits a Lean source into the tokens, the comments and the places where Lean itself would stop reading. */
export function lexLean(source: string): LexResult {
  const lexer = new Lexer(source);
  lexer.code(false);
  return { tokens: lexer.tokens, comments: lexer.comments, problems: lexer.problems };
}
