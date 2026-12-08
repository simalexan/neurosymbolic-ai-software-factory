// From the words of a shell command to the programs it starts: assignments, control words and
// wrappers such as `env`, `timeout` and `sh -c` are taken off, so a rule sees `rm` and its
// arguments however the command was dressed.
//
// What cannot be read is refused, not guessed: `eval`, `source`, a shell fed from stdin, a command
// name the shell computes, `sudo` with options.
import { basename } from "node:path";
import { lexShell, type RawCommand, type Redirect, type Word } from "./lex.ts";

export type SimpleCommand = {
  /** The program's name without its folder: `/bin/rm` is `rm`. Empty for a bare redirection. */
  readonly name: string;
  readonly args: readonly Word[];
  readonly redirects: readonly Redirect[];
  /** More arguments arrive at run time (`xargs`), so the listed ones are not all of them. */
  readonly moreArgs: boolean;
  /** The program runs in a shell of its own, so a `cd` it makes does not last. */
  readonly subshell: boolean;
  /** The program follows `&&`: it runs only if the one before it succeeded. */
  readonly chained: boolean;
};

export type CommandReading = { readonly ok: true; readonly commands: readonly SimpleCommand[] } | { readonly ok: false; readonly why: string };

const MAX_SHELL_DEPTH = 8;
const KEYWORDS = new Set(["if", "then", "elif", "else", "fi", "while", "until", "do", "done", "!", "{", "}"]);
const LOOP_HEADS = new Set(["for", "select"]);
const UNREAD_KEYWORDS = new Set(["case", "function", "coproc"]);
const RUNS_UNSEEN_TEXT = new Set(["eval", "source", "."]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;

class Unreadable extends Error {}

function isAssignment(word: Word): boolean {
  const first = word.parts[0];
  return first !== undefined && !first.literal && ASSIGNMENT.test(first.text);
}

function isQuoted(word: Word): boolean {
  return word.parts.some((part) => part.literal);
}

function isFlag(word: Word): boolean {
  return word.text.length > 1 && word.text.startsWith("-");
}

/**
 * A wrapper's own options: `plain` take no value, `valued` take the next word, and `glued` matches
 * an option written together with its value (`-n5`, `--signal=KILL`).
 */
type Options = { readonly plain: readonly string[]; readonly valued: readonly string[]; readonly glued: RegExp | null };

/**
 * The arguments after a wrapper's options. An option the table does not know is refused: if it
 * took a value, that value would pass for the program and the program for its argument.
 */
function dropOptions(wrapper: string, args: readonly Word[], options: Options): Word[] {
  let i = 0;
  while (i < args.length) {
    const word = args[i];
    if (word === undefined || !isFlag(word)) break;
    i += 1;
    if (word.text === "--") break;
    if (options.valued.includes(word.text)) i += 1;
    else if (!options.plain.includes(word.text) && !(options.glued?.test(word.text) ?? false)) {
      throw new Unreadable(`\`${wrapper}\` is used with an option the guard does not know`);
    }
  }
  return args.slice(i);
}

const NO_OPTIONS: Options = { plain: [], valued: [], glued: null };
const ENV: Options = { plain: ["-i", "-0", "-v", "--ignore-environment", "--null", "--debug"], valued: ["-u", "--unset", "-C", "--chdir", "-P"], glued: /^--(?:unset|chdir)=/ };
const TIMEOUT: Options = { plain: ["--foreground", "--preserve-status", "-v", "--verbose", "-p"], valued: ["-s", "--signal", "-k", "--kill-after"], glued: /^--(?:signal|kill-after)=|^-[sk]./ };
const XARGS: Options = {
  plain: ["-0", "-r", "-t", "-p", "-x", "-o", "--null", "--no-run-if-empty", "--verbose", "--interactive", "--exit", "--open-tty"],
  valued: ["-I", "-n", "-P", "-L", "-s", "-E", "-d", "-a", "-J", "-R", "-S", "--max-args", "--max-procs", "--replace", "--delimiter", "--arg-file"],
  glued: /^-[InPLsEdaJRS].|^--(?:max-args|max-procs|replace|delimiter|arg-file|max-lines|max-chars)=/,
};

function withoutOptions(name: string): (args: readonly Word[]) => Word[] {
  return (args) => {
    if (args[0] !== undefined && isFlag(args[0])) throw new Unreadable(`\`${name}\` is used with options`);
    return [...args];
  };
}

/** What is left of the arguments once a wrapper and its own options are taken off. */
const WRAPPERS: Readonly<Record<string, (args: readonly Word[]) => Word[]>> = {
  env: (args) => {
    if (args.some((word) => word.text.startsWith("-S") || word.text.startsWith("--split-string"))) {
      throw new Unreadable("`env -S` splits a string into a command");
    }
    let rest = dropOptions("env", args, ENV);
    while (rest[0] !== undefined && isAssignment(rest[0])) rest = rest.slice(1);
    return rest;
  },
  // `command -v name` only looks a name up; nothing runs.
  command: (args) => (args.some((word, i) => i < 2 && /^-[a-zA-Z]*[vV]/.test(word.text)) ? [] : dropOptions("command", args, { plain: ["-p"], valued: [], glued: null })),
  builtin: withoutOptions("builtin"),
  noglob: withoutOptions("noglob"),
  nocorrect: withoutOptions("nocorrect"),
  nohup: (args) => dropOptions("nohup", args, NO_OPTIONS),
  exec: (args) => dropOptions("exec", args, { plain: ["-c", "-l"], valued: ["-a"], glued: null }),
  time: (args) => dropOptions("time", args, { plain: ["-p", "-l", "-h", "-v"], valued: ["-o", "-f"], glued: null }),
  nice: (args) => dropOptions("nice", args, { plain: [], valued: ["-n", "--adjustment"], glued: /^-n?[0-9]+$|^--adjustment=/ }),
  stdbuf: (args) => dropOptions("stdbuf", args, { plain: [], valued: ["-i", "-o", "-e"], glued: /^-[ioe].|^--(?:input|output|error)=/ }),
  timeout: (args) => dropOptions("timeout", args, TIMEOUT).slice(1),
  gtimeout: (args) => dropOptions("gtimeout", args, TIMEOUT).slice(1),
  // zsh: `repeat 3 cmd` runs cmd three times.
  repeat: (args) => args.slice(1),
  sudo: withoutOptions("sudo"),
  doas: withoutOptions("doas"),
  xargs: (args) => dropOptions("xargs", args, XARGS),
};

/**
 * The script of `sh -c <script>`: the word after the first option group that holds `c`.
 * undefined when the shell is given no `-c`; null when the script is computed.
 */
function inlineScript(args: readonly Word[]): Word | null | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) return undefined;
    // `-o pipefail`: the option's value is the next word, not a script file.
    if (/^[-+][oO]$/.test(word.text)) {
      i += 1;
      continue;
    }
    if (!isFlag(word) && !word.text.startsWith("+")) return undefined;
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(word.text)) {
      const script = args[i + 1];
      return script === undefined || script.dynamic ? null : script;
    }
  }
  return undefined;
}

function simplify(raw: RawCommand, home: string, depth: number, out: SimpleCommand[]): void {
  // The script of `sh -c` runs in a child shell, whatever its own text says.
  const subshell = raw.subshell || depth > 0;
  let words: Word[] = [...raw.words];
  let moreArgs = false;
  for (let round = 0; round < 32; round += 1) {
    while (words[0] !== undefined && isAssignment(words[0])) words = words.slice(1);
    const head = words[0];
    if (head === undefined) break;
    if (head.dynamic) throw new Unreadable("the name of a command is computed");
    const name = basename(head.text);
    if (!isQuoted(head)) {
      if (KEYWORDS.has(head.text)) {
        words = words.slice(1);
        continue;
      }
      // `for x in a b c`: the words are a list, not a command. The loop body follows as its own commands.
      if (LOOP_HEADS.has(head.text)) {
        words = [];
        break;
      }
      if (UNREAD_KEYWORDS.has(head.text)) throw new Unreadable(`it uses \`${head.text}\``);
    }
    if (RUNS_UNSEEN_TEXT.has(name)) throw new Unreadable(`\`${name}\` runs text the guard cannot see`);
    const unwrap = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined;
    if (unwrap !== undefined) {
      if (name === "xargs") moreArgs = true;
      words = unwrap(words.slice(1));
      continue;
    }
    if (SHELLS.has(name)) {
      const script = inlineScript(words.slice(1));
      if (script === null) throw new Unreadable(`\`${name} -c\` runs a script the shell computes`);
      if (script !== undefined) {
        readInto(script.text, home, depth + 1, out);
        words = [];
        break;
      }
      if (!words.slice(1).some((word) => !isFlag(word) && !word.text.startsWith("+"))) throw new Unreadable(`\`${name}\` reads its commands from stdin`);
    }
    break;
  }
  const head = words[0];
  if (head === undefined) {
    if (raw.redirects.length > 0) out.push({ name: "", args: [], redirects: raw.redirects, moreArgs: false, subshell, chained: raw.chained });
    return;
  }
  // A wrapper option this file does not know would otherwise pass for the program's name.
  if (head.text.startsWith("-")) throw new Unreadable(`a command starts with the option \`${head.text}\``);
  out.push({ name: basename(head.text), args: words.slice(1), redirects: raw.redirects, moreArgs, subshell, chained: raw.chained });
}

function readInto(text: string, home: string, depth: number, out: SimpleCommand[]): void {
  if (depth > MAX_SHELL_DEPTH) throw new Unreadable("shells are nested too deeply");
  const lexed = lexShell(text, home);
  if (!lexed.ok) throw new Unreadable(lexed.why);
  for (const raw of lexed.commands) simplify(raw, home, depth, out);
}

/** The programs a shell command starts, or why the guard cannot read it. Never throws. */
export function readCommand(text: string, home: string): CommandReading {
  const commands: SimpleCommand[] = [];
  try {
    readInto(text, home, 0, commands);
    return { ok: true, commands };
  } catch (error) {
    if (error instanceof Unreadable) return { ok: false, why: error.message };
    throw error;
  }
}
