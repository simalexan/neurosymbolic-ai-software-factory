// Which paths one program would write to, read from its name and its arguments.
//
// The list is best effort by design: redirections, `tee`, `sed -i`, `perl -i`, `mv`, `cp`, `ln`,
// `install`, `rsync`, `rm`, `unlink`, `rmdir`, `shred`, `truncate`, `dd of=`, `find -delete` and
// `find -exec <one of these>`, `patch`, `tar -x`, `unzip`, and the git commands that rewrite the
// working tree. A script run by `node`, `python` or `awk` writes what it likes and is not seen.
import { staticWord, type Word } from "./lex.ts";
import type { SimpleCommand } from "./read-command.ts";

export type Target =
  /**
   * The path itself, and everything under it when it is a folder. `maybe` marks a word that is a
   * path only if it exists (`git checkout main` names a branch, `git checkout Spec.lean` a file).
   */
  | { readonly kind: "path"; readonly word: Word; readonly by: string; readonly maybe?: true }
  /** `cp a b dest`: `dest`, or `dest/<name of each source>` when `dest` is a folder. */
  | { readonly kind: "into"; readonly dest: Word; readonly sources: readonly Word[]; readonly by: string }
  /** Any tracked file of the repository the command runs in. Not named by the command, so not explicit. */
  | { readonly kind: "repository"; readonly by: string };

export type Effects = {
  readonly targets: readonly Target[];
  /** The folder a `cd` moves to: a word, "home" for a bare `cd`, or "unknown" when the shell computes it. */
  readonly cd: Word | "home" | "unknown" | null;
  /** `git -C dir`, `tar -C dir`, `patch -d dir`: the folder this one program works in. */
  readonly inFolder: Word | null;
  /** True when the program is one that writes to the paths it is given, whether or not any is listed. */
  readonly writer: boolean;
  /** Why the writes of this program cannot be told, or null. */
  readonly unreadable: string | null;
};

const WRITES_REDIRECT = new Set([">", ">>", ">|", "&>", ">&", "<>"]);
/** Programs that write to, or remove, every path they are given. */
const WRITES_ITS_OPERANDS = new Set(["rm", "unlink", "rmdir", "shred", "truncate", "tee"]);
/** Options whose value is the next word, so that the value is not taken for a path. */
const VALUED: Readonly<Record<string, readonly string[]>> = {
  shred: ["-n", "--iterations", "-s", "--size"],
  truncate: ["-s", "--size", "-r", "--reference"],
  mv: ["-S", "--suffix"],
  cp: ["-S", "--suffix"],
  ln: ["-S", "--suffix"],
  install: ["-m", "-o", "-g", "-B", "-f", "-S", "--mode", "--owner", "--group", "--suffix"],
  rsync: ["-e", "--rsh", "-f", "--filter", "--exclude", "--include", "--exclude-from", "--include-from", "--files-from", "-T", "--temp-dir", "--chmod", "--chown", "--link-dest", "--compare-dest", "--copy-dest", "--backup-dir", "--log-file", "--partial-dir", "--timeout", "--bwlimit", "--port"],
  patch: ["-p", "--strip", "-i", "--input", "-D", "--ifdef", "-F", "--fuzz", "-B", "--prefix", "-V", "--version-control", "-Y", "--basename-prefix", "-z", "--suffix"],
  sed: ["-e", "--expression", "-f", "--file", "-l", "--line-length"],
  perl: ["-e", "-E"],
};
const COPIES = new Set(["cp", "ln", "install", "rsync"]);
/** GNU tools as Homebrew installs them: `gsed` is `sed`. */
const GNU_PREFIXED = /^g(?=(?:rm|unlink|rmdir|shred|truncate|tee|cp|ln|install|mv|sed|dd|find|tar|patch)$)/;

/** These take paths and nothing else, so with a path named they touch no other file. */
const GIT_PATHS_ONLY = new Set(["restore", "rm", "mv"]);
const GIT_REWRITES = new Set(["checkout", "restore", "reset", "switch", "stash", "clean", "rm", "mv", "apply", "am", "merge", "pull", "rebase", "revert", "cherry-pick"]);
const GIT_GLOBAL_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--super-prefix"]);
const FIND_RUNS = new Set(["-exec", "-execdir", "-ok", "-okdir"]);
const FIND_WRITES_FILE = new Set(["-fprint", "-fprint0", "-fprintf", "-fls"]);

function isFlag(word: Word): boolean {
  return word.text.length > 1 && word.text.startsWith("-");
}

/**
 * The arguments that are not options. After `--` every word is one. Empty words name nothing.
 * `valued` lists the options whose value is the next word; that value is not an operand.
 */
function operands(args: readonly Word[], valued: readonly string[] = []): Word[] {
  const out: Word[] = [];
  let onlyOperands = false;
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) continue;
    if (!onlyOperands && word.text === "--") onlyOperands = true;
    else if (onlyOperands || !isFlag(word)) {
      if (word.text !== "" && word.text !== "-") out.push(word);
    } else if (valued.includes(word.text)) i += 1;
  }
  return out;
}

/**
 * The files `sed -i` or `perl -i` rewrites. The first operand is the script unless one was given
 * with `-e` or `-f`, and BSD sed takes the backup suffix as a word of its own after `-i`.
 */
function editedInPlace(args: readonly Word[], valued: readonly string[], suffixAfterI: boolean): Word[] {
  const rest: Word[] = [];
  let scriptGiven = false;
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) continue;
    if (valued.includes(word.text)) {
      scriptGiven = true;
      i += 1;
    } else if (suffixAfterI && word.text === "-i" && /^(?:\.[A-Za-z0-9~_-]*)?$/.test(args[i + 1]?.text ?? "x")) {
      i += 1;
    } else rest.push(word);
  }
  const files = operands(rest);
  return scriptGiven ? files : files.slice(1);
}

function flags(args: readonly Word[]): Word[] {
  const out: Word[] = [];
  for (const word of args) {
    if (word.text === "--") break;
    if (isFlag(word)) out.push(word);
  }
  return out;
}

/** The value of an option given as `-C dir`, `--directory dir` or `--directory=dir`. */
function optionValue(args: readonly Word[], names: readonly string[]): Word | null {
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) continue;
    if (names.includes(word.text)) return args[i + 1] ?? null;
    for (const name of names) {
      if (name.startsWith("--") && word.text.startsWith(`${name}=`)) return { ...staticWord(word.text.slice(name.length + 1)), dynamic: word.dynamic };
    }
  }
  return null;
}

function paths(words: readonly Word[], by: string): Target[] {
  return words.map((word) => ({ kind: "path", word, by }));
}

function gitEffects(args: readonly Word[]): { targets: Target[]; inFolder: Word | null; unreadable: string | null } {
  let i = 0;
  let inFolder: Word | null = null;
  let movedTree = false;
  while (i < args.length) {
    const word = args[i];
    if (word === undefined || !isFlag(word)) break;
    if (word.text === "-C") inFolder = args[i + 1] ?? null;
    if (word.text.startsWith("--work-tree") || word.text.startsWith("--git-dir")) movedTree = true;
    i += GIT_GLOBAL_WITH_VALUE.has(word.text) ? 2 : 1;
  }
  const sub = args[i]?.text ?? "";
  const rest = args.slice(i + 1);
  if (!GIT_REWRITES.has(sub)) return { targets: [], inFolder, unreadable: null };
  const by = `git ${sub}`;
  if (movedTree) return { targets: [], inFolder, unreadable: `\`${by}\` is pointed at another working tree` };
  const named = operands(rest);
  const dashes = rest.findIndex((word) => word.text === "--");
  const afterDashes = dashes < 0 ? [] : rest.slice(dashes + 1);
  // These forms list or touch the index only; the working tree stays as it is.
  if (sub === "stash" && (named[0]?.text === "list" || named[0]?.text === "show")) return { targets: [], inFolder, unreadable: null };
  if (sub === "reset" && !flags(rest).some((flag) => ["--hard", "--merge", "--keep"].includes(flag.text))) return { targets: [], inFolder, unreadable: null };
  const limited = dashes >= 0 || (GIT_PATHS_ONLY.has(sub) && named.length > 0);
  // Before `--` a word may be a branch or a commit; it counts as a path only if it exists as one.
  const sure = (word: Word): boolean => GIT_PATHS_ONLY.has(sub) || afterDashes.includes(word);
  const targets: Target[] = named.map((word) => (sure(word) ? { kind: "path", word, by } : { kind: "path", word, by, maybe: true }));
  return { targets: limited ? targets : [...targets, { kind: "repository", by }], inFolder, unreadable: null };
}

function findEffects(args: readonly Word[]): { targets: Target[]; unreadable: string | null } {
  let i = 0;
  // BSD find takes -H -L -P -E -X -d -s -x before the folders, and -f <folder>.
  while (i < args.length && /^-[HLPEXdsx]+$/.test(args[i]?.text ?? "")) i += 1;
  const roots: Word[] = [];
  while (i < args.length) {
    const word = args[i];
    if (word === undefined || isFlag(word) || word.text === "!" || word.text === "(") break;
    if (word.text !== "") roots.push(word);
    i += 1;
  }
  if (roots.length === 0) roots.push(staticWord("."));
  const targets: Target[] = [];
  let writes: string | null = null;
  for (; i < args.length; i += 1) {
    const word = args[i];
    if (word === undefined) continue;
    if (word.text === "-delete") writes = "find -delete";
    if (FIND_WRITES_FILE.has(word.text)) {
      const file = args[i + 1];
      if (file !== undefined) targets.push({ kind: "path", word: file, by: `find ${word.text}` });
    }
    if (FIND_RUNS.has(word.text)) {
      const inner: Word[] = [];
      for (i += 1; i < args.length; i += 1) {
        const next = args[i];
        if (next === undefined || next.text === ";" || next.text === "+") break;
        inner.push(next);
      }
      const name = ((inner[0]?.text ?? "").split("/").pop() ?? "").replace(GNU_PREFIXED, "");
      const run = effectsOf({ name, args: inner.slice(1), redirects: [], moreArgs: false, subshell: true, chained: false });
      const dest = inner.at(-1);
      if (COPIES.has(name) && dest !== undefined && dest.text !== "{}") {
        // `find … -exec cp {} dest`: the found files are read; what is written lies in `dest`.
        targets.push({ kind: "path", word: dest, by: `find ${word.text} ${name}` });
      } else if (run.writer || run.unreadable !== null) {
        // The found paths are what the program is run on, so the folders searched are what it writes.
        writes = `find ${word.text} ${name}`;
      } else if (["sh", "bash", "zsh", "dash", "ksh", "xargs", "env"].includes(name)) return { targets: [], unreadable: `\`find ${word.text}\` starts \`${name}\`, which the guard cannot follow` };
    }
  }
  if (writes !== null) targets.push(...paths(roots, writes));
  return { targets, unreadable: null };
}

/** What this one program writes to, as far as its name and arguments tell. */
export function effectsOf(command: SimpleCommand): Effects {
  const name = command.name.replace(GNU_PREFIXED, "");
  const args = command.args;
  const targets: Target[] = [];
  let cd: Word | "home" | "unknown" | null = null;
  let inFolder: Word | null = null;
  let unreadable: string | null = null;
  let writer = true;

  for (const redirect of command.redirects) {
    if (WRITES_REDIRECT.has(redirect.op)) targets.push({ kind: "path", word: redirect.target, by: `the redirection \`${redirect.op}\`` });
  }

  if (name === "cd" || name === "pushd" || name === "chdir") {
    const to = operands(args)[0];
    if (to === undefined) cd = name === "pushd" ? null : "home";
    else cd = to.dynamic || to.glob || to.text === "-" ? "unknown" : to;
    writer = false;
  } else if (WRITES_ITS_OPERANDS.has(name)) {
    targets.push(...paths(operands(args, VALUED[name]), name));
  } else if (name === "mv" || COPIES.has(name)) {
    const named = operands(args, VALUED[name]);
    const folder = optionValue(args, ["-t", "--target-directory"]);
    const dest = folder ?? named.at(-1);
    const sources = folder === null ? named.slice(0, -1) : named.filter((word) => word !== folder);
    if (name === "mv") targets.push(...paths(sources, name));
    if (dest !== undefined) targets.push({ kind: "into", dest, sources, by: name });
  } else if (name === "sed") {
    writer = flags(args).some((flag) => /^-[A-Za-z]*i/.test(flag.text) || flag.text.startsWith("--in-place"));
    if (writer) targets.push(...paths(editedInPlace(args, VALUED["sed"] ?? [], true), "sed -i"));
  } else if (name === "perl") {
    writer = flags(args).some((flag) => /^-(?![MmI])[A-Za-z0-9]*i/.test(flag.text));
    if (writer) targets.push(...paths(editedInPlace(args, VALUED["perl"] ?? [], false), "perl -i"));
  } else if (name === "dd") {
    for (const word of args) {
      if (word.text.startsWith("of=")) targets.push({ kind: "path", word: { ...staticWord(word.text.slice(3)), dynamic: word.dynamic }, by: "dd of=" });
    }
  } else if (name === "patch") {
    inFolder = optionValue(args, ["-d", "--directory"]);
    targets.push(...paths([staticWord("."), ...operands(args, VALUED["patch"])], "patch"));
  } else if (name === "tar" || name === "bsdtar") {
    const extracts = (flag: Word): boolean => flag.text === "--extract" || flag.text === "--get" || /^-[A-Za-z]*x[A-Za-z]*$/.test(flag.text);
    writer = /^[A-Za-z]*x[A-Za-z]*$/.test(args[0]?.text ?? "") || flags(args).some(extracts);
    if (writer) {
      inFolder = optionValue(args, ["-C", "--directory"]);
      targets.push({ kind: "path", word: staticWord("."), by: "tar -x" });
    }
  } else if (name === "unzip") {
    // -l, -p, -t and -Z list, print or test; nothing is unpacked.
    writer = !flags(args).some((flag) => /^-[A-Za-z]*[lptZ]/.test(flag.text));
    if (writer) targets.push(...paths([optionValue(args, ["-d"]) ?? staticWord(".")], "unzip"));
  } else if (name === "find") {
    const found = findEffects(args);
    targets.push(...found.targets);
    unreadable = found.unreadable;
    writer = found.targets.length > 0;
  } else if (name === "git") {
    const git = gitEffects(args);
    targets.push(...git.targets);
    inFolder = git.inFolder;
    unreadable = git.unreadable;
    writer = git.targets.length > 0;
  } else {
    writer = false;
  }

  if (unreadable === null && command.moreArgs && writer) unreadable = `\`xargs\` feeds \`${name}\` paths the guard cannot see`;
  if (unreadable === null) {
    for (const target of targets) {
      const computed = target.kind === "path" ? target.word.dynamic && target.maybe !== true : target.kind === "into" ? target.dest.dynamic : false;
      if (computed) unreadable = `a path that ${target.by} writes to is computed by the shell`;
    }
  }
  if (unreadable === null && inFolder !== null && (inFolder.dynamic || inFolder.glob) && targets.length > 0) unreadable = `the folder \`${name}\` works in is computed by the shell`;
  return { targets, cd, inFolder, writer, unreadable };
}
