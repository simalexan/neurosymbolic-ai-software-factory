// Reads the text of a shell command into simple commands: words and redirections.
//
// CLAIM. When `lexShell` answers ok, every simple command the shell would run for this text is in
// the list, in order, with the same words, or with a word marked `dynamic` where the shell computes
// it. That covers quoting, `;`, `&&`, `||`, `|`, `&`, newlines, `( … )`, `$( … )`, heredocs and
// redirections. Anything else it does not read, and says so: backticks, process substitution,
// `(( … ))`, `case`, function definitions, an unquoted heredoc that runs a substitution.
//
// EVIDENCE. tests/guard/shell-lex.test.ts compares the words with what /bin/sh passes to a command,
// on fixed cases and on random words: bash on macOS, dash on Debian and Ubuntu. zsh was compared by
// hand on 2,500 random words: it refuses some words this reader reads (a lone `}`), and it makes an
// empty word of a backslash at the very end; no other difference showed. A word whose reading
// differs between the shells (`~"x"`, `=name`, a backslash at the very end of the text) is marked
// as computed.
//
// WHAT IT IS NOT. This is a reader for the token rules, not a shell. It knows no alias, no function
// and no variable value, and a program the command starts can do anything.

/** A run of characters of a word. `literal` text was quoted or escaped: no pattern character in it is live. */
export type Part = { readonly text: string; readonly literal: boolean };

export type Word = {
  /** The word with its quotes removed. Where the shell would substitute, the source text stands in. */
  readonly text: string;
  /** The shell computes part of this word (a variable, a substitution), so `text` is not what the command gets. */
  readonly dynamic: boolean;
  /** An unquoted `*`, `?`, `[` or `{` lets the shell turn this word into other paths. */
  readonly glob: boolean;
  readonly parts: readonly Part[];
};

/** `op` is `>`, `>>`, `>|`, `&>`, `>&` or `<>`: the redirections that write. Reads are dropped. */
export type Redirect = { readonly op: string; readonly target: Word };

export type RawCommand = {
  readonly words: Word[];
  readonly redirects: Redirect[];
  /** The command runs in a shell of its own (`( … )`, `$( … )`, a pipeline, `&`), so a `cd` in it does not last. */
  subshell: boolean;
  /** The command follows `&&`: it runs only if the one before it succeeded. */
  readonly chained: boolean;
};

export type Lexed = { readonly ok: true; readonly commands: RawCommand[] } | { readonly ok: false; readonly why: string };

const MAX_LENGTH = 200_000;
const MAX_DEPTH = 16;
const META = new Set([" ", "\t", "\n", ";", "&", "|", "(", ")", "<", ">"]);

class Unreadable extends Error {}

type Heredoc = { readonly delimiter: string; readonly stripTabs: boolean; readonly literal: boolean };

export function staticWord(text: string): Word {
  return { text, dynamic: false, glob: false, parts: [{ text, literal: true }] };
}

export function lexShell(source: string, home: string): Lexed {
  if (source.length > MAX_LENGTH) return { ok: false, why: "it is too long to read" };
  const commands: RawCommand[] = [];
  let heredocs: Heredoc[] = [];
  let pos = 0;

  const fail = (why: string): never => {
    throw new Unreadable(why);
  };
  const peek = (offset = 0): string => source[pos + offset] ?? "";
  const atEnd = (): boolean => pos >= source.length;

  const skipBlanks = (): void => {
    for (;;) {
      const c = peek();
      if (c === " " || c === "\t") pos += 1;
      else if (c === "\\" && peek(1) === "\n") pos += 2;
      else return;
    }
  };

  const readHeredocBodies = (): void => {
    for (const heredoc of heredocs) {
      let closed = false;
      let body = "";
      while (!atEnd()) {
        const end = source.indexOf("\n", pos);
        const line = end < 0 ? source.slice(pos) : source.slice(pos, end);
        pos = end < 0 ? source.length : end + 1;
        if ((heredoc.stripTabs ? line.replace(/^\t+/, "") : line) === heredoc.delimiter) {
          closed = true;
          break;
        }
        body += `${line}\n`;
      }
      if (!closed) fail("a heredoc has no end line");
      if (!heredoc.literal && (body.includes("$(") || body.includes("`"))) {
        fail("an unquoted heredoc runs a substitution (quote its end word, as in `<<'EOF'`)");
      }
    }
    heredocs = [];
  };

  // Reads `$…` at pos. Returns the source text it stands for and whether the shell computes it.
  const readDollar = (inQuotes: boolean, depth: number): { text: string; dynamic: boolean } => {
    const start = pos;
    const next = peek(1);
    if (next === "(") {
      if (peek(2) === "(") {
        const close = source.indexOf("))", pos + 3);
        if (close < 0) fail("an arithmetic expansion is not closed");
        const body = source.slice(pos + 3, close);
        if (body.includes("$(") || body.includes("`")) fail("an arithmetic expansion holds a substitution");
        pos = close + 2;
        return { text: source.slice(start, pos), dynamic: true };
      }
      pos += 2;
      readList(")", depth + 1);
      return { text: source.slice(start, pos), dynamic: true };
    }
    if (next === "{") {
      pos += 2;
      let level = 1;
      while (!atEnd() && level > 0) {
        const c = peek();
        if (c === "\\") pos += 1;
        else if (c === "'" || c === '"') {
          const close = source.indexOf(c, pos + 1);
          if (close < 0) fail("a quote is not closed");
          if (source.slice(pos, close).includes("$(") || source.slice(pos, close).includes("`")) fail("a `${…}` holds a substitution");
          pos = close;
        } else if (c === "`" || (c === "$" && peek(1) === "(")) fail("a `${…}` holds a substitution");
        else if (c === "{") level += 1;
        else if (c === "}") level -= 1;
        pos += 1;
      }
      if (level > 0) fail("a `${` is not closed");
      return { text: source.slice(start, pos), dynamic: true };
    }
    if (/[A-Za-z_]/.test(next)) {
      pos += 2;
      while (/[A-Za-z0-9_]/.test(peek())) pos += 1;
      return { text: source.slice(start, pos), dynamic: true };
    }
    if (next !== "" && "0123456789@*#?$!-".includes(next)) {
      pos += 2;
      return { text: source.slice(start, pos), dynamic: true };
    }
    if (next === "'" && !inQuotes) {
      pos += 2;
      while (!atEnd() && peek() !== "'") pos += peek() === "\\" ? 2 : 1;
      if (atEnd()) fail("a quote is not closed");
      pos += 1;
      return { text: source.slice(start, pos), dynamic: true };
    }
    pos += 1;
    return { text: "$", dynamic: false };
  };

  const readWord = (depth: number): Word => {
    const parts: Part[] = [];
    let dynamic = false;
    let open = "";
    const flush = (): void => {
      if (open !== "") parts.push({ text: open, literal: false });
      open = "";
    };
    const literal = (text: string): void => {
      flush();
      parts.push({ text, literal: true });
    };
    for (;;) {
      const c = peek();
      if (atEnd() || META.has(c)) break;
      if (c === "\\") {
        // A backslash before a newline joins two lines. One at the very end of the text is dropped by
        // bash and zsh and kept as a `\` by dash, the /bin/sh of Debian and Ubuntu: the word is computed.
        if (peek(1) === "\n") pos += 2;
        else if (pos + 1 >= source.length) {
          pos += 1;
          dynamic = true;
        } else {
          literal(peek(1));
          pos += 2;
        }
      } else if (c === "'") {
        const close = source.indexOf("'", pos + 1);
        if (close < 0) fail("a quote is not closed");
        literal(source.slice(pos + 1, close));
        pos = close + 1;
      } else if (c === '"') {
        pos += 1;
        let quoted = "";
        for (;;) {
          if (atEnd()) fail("a quote is not closed");
          const q = peek();
          if (q === '"') {
            pos += 1;
            break;
          }
          if (q === "`") fail("it uses a backtick substitution (write `$(…)`)");
          if (q === "\\") {
            const escaped = peek(1);
            if (escaped === "\n") pos += 2;
            else if (escaped === "$" || escaped === "`" || escaped === '"' || escaped === "\\") {
              quoted += escaped;
              pos += 2;
            } else {
              quoted += "\\";
              pos += 1;
            }
          } else if (q === "$") {
            const dollar = readDollar(true, depth);
            quoted += dollar.text;
            dynamic ||= dollar.dynamic;
          } else {
            quoted += q;
            pos += 1;
          }
        }
        literal(quoted);
      } else if (c === "`") {
        fail("it uses a backtick substitution (write `$(…)`)");
      } else if (c === "$") {
        const dollar = readDollar(false, depth);
        literal(dollar.text);
        dynamic ||= dollar.dynamic;
      } else {
        open += c;
        pos += 1;
      }
    }
    flush();
    if (parts.length === 0) fail("a word is missing where one must stand");

    // `~` and `~/x` are the home folder; `~name` is another user's, which the guard does not know.
    // With a quoted character before the first slash (`~"x"`), sh keeps the text and zsh expands
    // it: the guard takes neither side and marks the word as computed.
    const first = parts[0];
    if (first !== undefined && !first.literal && first.text.startsWith("~")) {
      const slash = first.text.indexOf("/");
      const name = slash < 0 ? first.text : first.text.slice(0, slash);
      if (name === "~" && (slash >= 0 || parts.length === 1)) parts.splice(0, 1, { text: home, literal: true }, { text: first.text.slice(1), literal: false });
      else dynamic = true;
    }
    // zsh reads `=name` as the path of the program `name`.
    if (first !== undefined && !first.literal && first.text.startsWith("=") && parts.map((part) => part.text).join("").length > 1) dynamic = true;
    const text = parts.map((part) => part.text).join("");
    const live = parts.filter((part) => !part.literal).map((part) => part.text).join("");
    const glob = /[*?\[]/.test(live) || (live.includes("{") && text !== "{" && text !== "{}");
    return { text, dynamic, glob, parts };
  };

  // `forced` is for the redirections that write: zsh spells "overwrite even if noclobber is set"
  // as `>!` and `>>!`, and the mark is not part of the file's name.
  const redirectTarget = (depth: number, forced = false): Word => {
    if (forced && (peek() === "!" || peek() === "|")) pos += 1;
    skipBlanks();
    return readWord(depth);
  };

  const readRedirect = (current: RawCommand, depth: number): void => {
    const three = source.slice(pos, pos + 3);
    if (peek(1) === "(") fail("it uses process substitution, `<(…)` or `>(…)`");
    if (three.startsWith("<<<")) {
      pos += 3;
      redirectTarget(depth);
    } else if (three.startsWith("<<")) {
      pos += 2;
      const stripTabs = peek() === "-";
      if (stripTabs) pos += 1;
      const end = redirectTarget(depth);
      if (end.dynamic) fail("the end word of a heredoc is computed");
      heredocs.push({ delimiter: end.text, stripTabs, literal: end.parts.some((part) => part.literal) });
    } else if (three.startsWith("<>")) {
      pos += 2;
      current.redirects.push({ op: "<>", target: redirectTarget(depth) });
    } else if (three.startsWith("<&")) {
      pos += 2;
      redirectTarget(depth);
    } else if (three.startsWith("<")) {
      pos += 1;
      redirectTarget(depth);
    } else if (three.startsWith(">>")) {
      pos += 2;
      current.redirects.push({ op: ">>", target: redirectTarget(depth, true) });
    } else if (three.startsWith(">|")) {
      pos += 2;
      current.redirects.push({ op: ">|", target: redirectTarget(depth) });
    } else if (three.startsWith(">&")) {
      pos += 2;
      const target = redirectTarget(depth);
      // `2>&1` and `>&-` copy or close a descriptor; anything else names a file.
      if (target.dynamic || !/^(?:[0-9]+|-)$/.test(target.text)) current.redirects.push({ op: ">&", target });
    } else {
      pos += 1;
      current.redirects.push({ op: ">", target: redirectTarget(depth, true) });
    }
  };

  function readList(closer: ")" | null, depth: number): void {
    if (depth > MAX_DEPTH) fail("it nests too deeply");
    let current: RawCommand = { words: [], redirects: [], subshell: depth > 0, chained: false };
    // `own` is true when the separator that ends the command puts it in a shell of its own;
    // `next` is true when the command after it is in one too (the right side of a pipe);
    // `and` is true when the separator is `&&`.
    const end = (own = false, next = false, and = false): void => {
      if (own) current.subshell = true;
      if (current.words.length > 0 || current.redirects.length > 0) commands.push(current);
      current = { words: [], redirects: [], subshell: depth > 0 || next, chained: and };
    };
    for (;;) {
      skipBlanks();
      if (atEnd()) {
        if (closer !== null) fail("a bracket is not closed");
        if (heredocs.length > 0) fail("a heredoc has no end line");
        end();
        return;
      }
      const c = peek();
      if (c === "\\" && pos + 1 >= source.length) {
        // bash and zsh drop a lone backslash at the very end; dash passes a word `\`. Neither is taken.
        pos += 1;
        current.words.push({ text: "\\", dynamic: true, glob: false, parts: [{ text: "\\", literal: true }] });
      } else if (c === "\n") {
        pos += 1;
        end();
        readHeredocBodies();
      } else if (c === "#") {
        const newline = source.indexOf("\n", pos);
        pos = newline < 0 ? source.length : newline;
      } else if (c === ";") {
        if (peek(1) === ";") fail("it uses `case`");
        pos += 1;
        end();
      } else if (c === "&") {
        if (peek(1) === ">") {
          pos += peek(2) === ">" ? 3 : 2;
          current.redirects.push({ op: "&>", target: redirectTarget(depth, true) });
        } else if (peek(1) === "&") {
          pos += 2;
          end(false, false, true);
        } else {
          pos += 1;
          end(true);
        }
      } else if (c === "|") {
        if (peek(1) === "|") {
          pos += 2;
          end();
        } else {
          pos += peek(1) === "&" ? 2 : 1;
          end(true, true);
        }
      } else if (c === "(") {
        if (current.words.length > 0) fail("it defines a function, sets an array or uses a pattern in brackets");
        if (peek(1) === "(") fail("it uses `((…))` arithmetic");
        pos += 1;
        readList(")", depth + 1);
      } else if (c === ")") {
        if (closer === null) fail("a bracket is not opened");
        pos += 1;
        end();
        return;
      } else if (c === "<" || c === ">") {
        readRedirect(current, depth);
      } else {
        // `2> file`: digits glued in front of a redirection name a descriptor, not a word.
        const descriptor = /^[0-9]+(?=[<>])/.exec(source.slice(pos, pos + 12));
        if (descriptor !== null) {
          pos += descriptor[0].length;
          readRedirect(current, depth);
        } else {
          current.words.push(readWord(depth));
        }
      }
    }
  }

  try {
    readList(null, 0);
    return { ok: true, commands };
  } catch (error) {
    if (error instanceof Unreadable) return { ok: false, why: error.message };
    throw error;
  }
}
