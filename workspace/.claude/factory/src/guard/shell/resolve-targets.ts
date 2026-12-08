// From the words a command writes to, to paths on disk.
//
// A relative path is read from the folder the command runs in, and a `cd` earlier in the command
// moves that folder. The guard keeps the set of folders the command could be in and reads each
// path from all of them.
// - A `cd` in the command's own shell to a folder that exists moves the whole set.
// - A `cd` in the command's own shell to a folder that is not there yet (`mkdir -p x && cd x && …`)
//   moves the set for the commands joined to it by `&&`, which run only if it succeeded. After
//   that the old folders come back in, because the `cd` may have failed.
// - A `cd` in a subshell or a pipeline only adds to the set: the guard does not follow where its
//   effect ends.
// The set can hold a folder too many, never one too few.
import { existsSync, lstatSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fold, isInside, pathForms } from "../path-forms.ts";
import type { Word } from "./lex.ts";
import type { SimpleCommand } from "./read-command.ts";
import { effectsOf } from "./write-targets.ts";

export type ResolvedTarget = {
  /** What writes: `rm`, `sed -i`, "the redirection `>`". */
  readonly by: string;
  /** False for "any file of the repository": the command names no path. */
  readonly explicit: boolean;
  /** The word as the command wrote it. */
  readonly shown: string;
  /** Every form of every path the word can name, over every folder the command may run in. */
  readonly forms: readonly string[];
  /** For a pattern such as `*.lean`: matches the rest of a path below one of `forms`. null for a plain path. */
  readonly pattern: RegExp | null;
};

export type ShellWrites = { readonly targets: readonly ResolvedTarget[]; readonly unreadable: string | null };

const MAX_FOLDERS = 32;

function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])];
}

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function existsAsPath(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function repositoryOf(folder: string): string | null {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dir === dirname(dir)) return null;
  }
}

type Char = { readonly c: string; readonly live: boolean };

function escapeForRegExp(c: string): string {
  return /[.*+?^${}()|[\]\\/]/.test(c) ? `\\${c}` : c;
}

/** One path segment of a shell pattern as regular-expression source. Over-matches where it is unsure. */
function segmentSource(chars: readonly Char[]): string {
  let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const { c, live } = chars[i] ?? { c: "", live: false };
    if (!live) out += escapeForRegExp(c);
    else if (c === "*") out += chars[i + 1]?.c === "*" && chars[i + 1]?.live === true ? ".*" : "[^/]*";
    else if (c === "?") out += "[^/]";
    else if (c === "[" || c === "{") {
      const closer = c === "[" ? "]" : "}";
      const close = chars.findIndex((other, j) => j > i + 1 && other.live && other.c === closer);
      if (close < 0) out += escapeForRegExp(c);
      else {
        // What a bracket or brace group can stand for is not worked out: it may be anything.
        out += c === "[" ? "[^/]" : ".*";
        i = close;
      }
    } else out += escapeForRegExp(c);
  }
  return out;
}

/** Splits a pattern word into the folder before its first pattern segment and a matcher for the rest. */
function patternOf(word: Word): { base: string; pattern: RegExp } | null {
  const chars: Char[] = word.parts.flatMap((part) => [...part.text].map((c) => ({ c, live: !part.literal })));
  const segments: Char[][] = [[]];
  for (const char of chars) {
    if (char.c === "/") segments.push([]);
    else segments.at(-1)?.push(char);
  }
  const first = segments.findIndex((segment) => segment.some((char) => char.live && "*?[{".includes(char.c)));
  if (first < 0) return null;
  const rest = segments.slice(first).filter((segment) => segment.length > 0);
  if (rest.some((segment) => segment.map((char) => char.c).join("") === "..")) return null;
  const before = segments.slice(0, first).map((segment) => segment.map((char) => char.c).join("")).join("/");
  const base = before === "" ? (word.text.startsWith("/") ? "/" : ".") : before;
  let pattern: RegExp;
  try {
    pattern = new RegExp(`^${rest.map(segmentSource).join("/")}(?:/.*)?$`, "i");
  } catch {
    pattern = /^.*$/;
  }
  return { base, pattern };
}

/** True when the target can name this path or a folder above it. */
export function coversPath(target: ResolvedTarget, forms: readonly string[]): boolean {
  for (const base of target.forms) {
    for (const form of forms) {
      if (!isInside(form, base)) continue;
      if (target.pattern === null) return true;
      if (fold(form) === fold(base)) continue;
      const rest = form.normalize("NFC").slice(base.normalize("NFC").length).replace(/^\/+/, "");
      if (target.pattern.test(rest)) return true;
    }
  }
  return false;
}

/** Every path the commands write to, as far as their text tells, and why the rest cannot be told. */
export function shellWrites(commands: readonly SimpleCommand[], cwd: string | null, home: string): ShellWrites {
  const targets: ResolvedTarget[] = [];
  let folders: string[] = cwd === null ? [] : [cwd];
  let lost: string | null = cwd === null ? "the folder the command runs in is not known" : null;
  // The folders to bring back once the `&&` chain after an unsure `cd` ends.
  let behind: string[] | null = null;
  let unreadable: string | null = null;
  const note = (why: string): void => {
    unreadable ??= why;
  };

  for (const command of commands) {
    const effects = effectsOf(command);
    if (effects.unreadable !== null) note(effects.unreadable);

    if (behind !== null && !command.chained) {
      folders = union(behind, folders);
      behind = null;
    }
    if (effects.cd === "unknown") lost ??= "a `cd` goes to a folder the shell computes";
    else if (effects.cd !== null) {
      const to = effects.cd === "home" ? home : effects.cd.text;
      const moved = [...new Set(isAbsolute(to) ? [resolve(to)] : folders.map((folder) => resolve(folder, to)))];
      if (command.subshell || moved.length === 0) folders = union(folders, moved);
      else {
        const sure = moved.every(isFolder);
        if (!sure) behind = union(behind ?? [], folders);
        // Wherever the shell was, after a `cd` to a full path that exists it is there.
        else if (isAbsolute(to)) lost = null;
        folders = moved;
      }
    }
    if (folders.length > MAX_FOLDERS) {
      note("it changes folder too many times to follow");
      folders = folders.slice(0, MAX_FOLDERS);
    }

    let here = folders;
    let hereLost = lost;
    if (effects.inFolder !== null && !effects.inFolder.dynamic && !effects.inFolder.glob) {
      const at = effects.inFolder.text;
      if (isAbsolute(at)) {
        here = [resolve(at)];
        hereLost = null;
      } else here = folders.map((folder) => resolve(folder, at));
    }
    const formsFrom = (path: string): string[] => {
      if (isAbsolute(path)) return pathForms("/", path);
      if (hereLost !== null) note(`a relative path is written to, and ${hereLost}`);
      return here.flatMap((folder) => pathForms(folder, path));
    };
    // For a word that may not be a path at all: no complaint when it cannot be placed.
    const formsQuietly = (path: string): string[] => (isAbsolute(path) ? pathForms("/", path) : here.flatMap((folder) => pathForms(folder, path)));
    const addWord = (word: Word, by: string, maybe = false): void => {
      if (word.dynamic) return;
      if (!word.glob) {
        const forms = [...new Set(maybe ? formsQuietly(word.text) : formsFrom(word.text))];
        if (!maybe || forms.some(existsAsPath)) targets.push({ by, explicit: true, shown: word.text, forms, pattern: null });
        return;
      }
      const split = patternOf(word);
      if (split === null) note("a pattern steps up a folder with `..`");
      else targets.push({ by, explicit: true, shown: word.text, forms: [...new Set(formsFrom(split.base))], pattern: split.pattern });
    };

    for (const target of effects.targets) {
      if (target.kind === "path") addWord(target.word, target.by, target.maybe === true);
      else if (target.kind === "repository") {
        if (hereLost !== null) note(`\`${target.by}\` rewrites a working tree, and ${hereLost}`);
        const roots = here.map(repositoryOf).filter((root): root is string => root !== null);
        if (roots.length > 0) targets.push({ by: target.by, explicit: false, shown: "the working tree", forms: [...new Set(roots.flatMap((root) => pathForms("/", root)))], pattern: null });
      } else if (target.dest.glob) addWord(target.dest, target.by);
      else if (!target.dest.dynamic) {
        const dest = target.dest.text;
        const forms: string[] = [];
        for (const folder of isAbsolute(dest) ? ["/"] : here) {
          const into = dest.endsWith("/") || isFolder(resolve(folder, dest));
          // A source whose name is not plain puts its contents, or files the guard cannot name, into `dest` itself.
          const plain = target.sources.every((source) => !source.dynamic && !source.glob && !source.text.endsWith("/") && ![".", "..", ""].includes(basename(source.text)));
          if (!into || !plain || target.sources.length === 0) forms.push(...pathForms(folder, dest));
          else for (const source of target.sources) forms.push(...pathForms(folder, join(dest, basename(source.text))));
        }
        if (!isAbsolute(dest) && hereLost !== null) note(`a relative path is written to, and ${hereLost}`);
        targets.push({ by: target.by, explicit: true, shown: dest, forms: [...new Set(forms)], pattern: null });
      }
    }
  }
  return { targets, unreadable };
}
