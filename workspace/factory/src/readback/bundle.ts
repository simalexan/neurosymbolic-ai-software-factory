// The reader bundle: Spec.lean with every comment removed, and a README. It is what a fresh
// reader is given, so that it turns the Lean back into English without having seen the sentences
// the Lean was translated from.
//
// CLAIM. If `buildBundle` succeeds, the bundle's Spec.lean
//   - is `stripComments` of the component's Spec.lean, with the same lines at the same numbers;
//   - passes the leak check (leak.ts): none of the four keywords, and no sentence of goals.md,
//     of world.md or of a keyword line of Spec.lean, word for word or folded.
// The second part is checked on the text that is written, so it holds even where the lexer
// behind `stripComments` reads a comment wrongly.
//
// STRING LITERALS AND NAMES STAY. They are part of what the Lean says: a reading of a Spec whose
// strings were blanked would be a reading of another Spec. So a sentence inside a string literal
// or spelled as a name is not removed. It is refused, and the writer takes it out of Spec.lean.
//
// WHAT IT LEAVES OUT. A paraphrase or a part of a sentence in a string or a name passes, and so
// does a name that gives the meaning away. Files that Spec.lean imports are not in the bundle.
import { lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { importsOf } from "../scan/imports-of.ts";
import { lexLean } from "../scan/lexer.ts";
import { stripComments } from "../scan/strip-comments.ts";
import { parseSpec } from "../spec/parse-spec.ts";
import { SPEC_FILE } from "../spec/read-spec.ts";
import { GOALS_FILE, parseGoalsMd, parseWorldMd, WORLD_FILE } from "../spec/sentences.ts";
import { transientDir } from "../util/transient-dir.ts";
import { renderBundleReadme } from "./bundle-readme.ts";
import { next, type Next } from "./direction.ts";
import { findLeaks, type Wording } from "./leak.ts";

export const BUNDLE_SPEC = "Spec.lean";
export const BUNDLE_README = "README.md";

/** `<transient>/readback/<component>`. The reader agent may read inside `<transient>/readback/` and nowhere else. */
export function bundleFolder(component: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  return join(transientDir(env), "readback", component);
}

export type Refusal = { readonly fact: string; readonly next: Next };

export type Bundle = { readonly ok: true; readonly spec: string; readonly readme: string; readonly goals: number } | { readonly ok: false; readonly refusals: readonly Refusal[] };

const RESTORE_FORM = next("writer", "restores the form of the file (check-spec lists every problem); a sentence itself changes only on the person's word");

/** What the reader is given for a Spec.lean with this text. */
export function bundleSpecOf(specText: string): string {
  return stripComments(specText);
}

function lineOfOffset(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) if (text.charCodeAt(i) === 0x0a) line += 1;
  return line;
}

/** Builds the bundle of the component in `dir` in memory, or says why the reader may not be given one. */
export function buildBundle(dir: string, component: string): Bundle {
  const refusals: Refusal[] = [];
  const read = (name: string): string | null => {
    const file = readTextFile(join(dir, name), name);
    if (file.kind === "text") return file.text;
    refusals.push({ fact: file.kind === "absent" ? `${name} is missing` : file.problem, next: next("writer", `provides ${name} before the read-back`) });
    return null;
  };
  const specText = read(SPEC_FILE);
  const goalsText = read(GOALS_FILE);
  const worldText = read(WORLD_FILE);
  if (specText === null || goalsText === null || worldText === null) return { ok: false, refusals };

  // Without the sentences there is nothing to hold the bundle against, so a file that does not parse stops it.
  const goals = parseGoalsMd(goalsText);
  const world = parseWorldMd(worldText);
  for (const problem of goals.problems) refusals.push({ fact: `${GOALS_FILE} ${problem}`, next: RESTORE_FORM });
  for (const problem of world.problems) refusals.push({ fact: `${WORLD_FILE} ${problem}`, next: RESTORE_FORM });

  // Where the lexer cannot tell code from comment, neither can the bundle.
  for (const problem of lexLean(specText).problems) {
    refusals.push({ fact: `${SPEC_FILE} line ${lineOfOffset(specText, problem.offset)} cannot be split into code and comment: ${problem.message}`, next: next("writer", `rewrites that line of ${SPEC_FILE}`) });
  }
  if (refusals.length > 0) return { ok: false, refusals };

  const spec = bundleSpecOf(specText);
  const parsed = parseSpec(specText);
  const everyWording: Wording[] = [
    ...goals.goals.map((goal) => ({ source: `${GOALS_FILE} line ${goal.line}`, sentence: goal.sentence })),
    ...world.promises.map((promise) => ({ source: `${WORLD_FILE} line ${promise.line}`, sentence: promise.sentence })),
    ...[...parsed.goals, ...parsed.subGoals, ...parsed.assumptions, ...parsed.bounds].map((line) => ({ source: `the comment on ${SPEC_FILE} line ${line.line}`, sentence: line.sentence })),
  ];
  // A goal's sentence is in goals.md and in its comment: one refusal per sentence, named after the person's file.
  const wordings = everyWording.filter((wording, index) => everyWording.findIndex((earlier) => earlier.sentence === wording.sentence) === index);
  for (const leak of findLeaks(spec, wordings)) {
    const fact =
      leak.kind === "keyword"
        ? `${SPEC_FILE} line ${leak.line} still holds the keyword "${leak.source}" once its comments are removed`
        : `${SPEC_FILE} line ${leak.line} still holds the sentence of ${leak.source} once its comments are removed (in a string literal or a name)`;
    refusals.push({ fact, next: next("writer", `takes those words out of the Lean on line ${leak.line} of ${SPEC_FILE}; the reader must not see them`) });
  }
  if (refusals.length > 0) return { ok: false, refusals };

  return { ok: true, spec, readme: renderBundleReadme(component, goals.goals.length, importsOf(specText)), goals: goals.goals.length };
}

function isRealFolder(path: string): boolean | null {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return null;
  }
}

/**
 * Removes every file of an earlier bundle from `folder`. Null when done, otherwise why not.
 * It removes files and links, one by one, and refuses a folder inside: a recursive delete under a
 * path that somebody else could have turned into a link is not worth the convenience.
 */
export function clearBundle(folder: string): string | null {
  const parent = isRealFolder(dirname(folder));
  if (parent === null) return null;
  if (!parent) return "the readback folder of the transient directory is not a real folder (it may be a link); remove it and run the bundle again";
  const here = isRealFolder(folder);
  if (here === null) return null;
  if (!here) return "the bundle folder is not a real folder (it may be a link); remove it and run the bundle again";
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory()) return `the bundle folder holds a folder this tool did not write (${JSON.stringify(entry.name)}); remove it and run the bundle again`;
    rmSync(join(folder, entry.name), { force: true });
  }
  return null;
}

/** Writes the bundle into `folder`, which afterwards holds exactly Spec.lean and README.md. Null when done. */
export function writeBundle(folder: string, bundle: { readonly spec: string; readonly readme: string }): string | null {
  try {
    const cleared = clearBundle(folder);
    if (cleared !== null) return cleared;
    mkdirSync(folder, { recursive: true });
    if (isRealFolder(dirname(folder)) !== true || isRealFolder(folder) !== true) return "the bundle folder could not be made a real folder";
    writeFileSync(join(folder, BUNDLE_SPEC), bundle.spec, { flag: "wx" });
    writeFileSync(join(folder, BUNDLE_README), bundle.readme, { flag: "wx" });
  } catch {
    return "the bundle could not be written to the transient directory";
  }
  return null;
}

/** The Spec.lean of the bundle in `folder`, or null when there is none that can be read. */
export function readBundleSpec(folder: string): string | null {
  if (isRealFolder(folder) !== true) return null;
  const file = readTextFile(join(folder, BUNDLE_SPEC), BUNDLE_SPEC);
  return file.kind === "text" ? file.text : null;
}
