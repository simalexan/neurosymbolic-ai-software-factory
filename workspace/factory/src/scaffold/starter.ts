// What a new component starts with: the two files the person owns, both empty.
//
// Nothing else is created on purpose. Every other file of a component is written by a writer
// agent or by a tool at its own step, and a placeholder standing in its place would pass for
// work that nobody did: a Spec.lean with somebody else's goals, a factory.json that names
// theorems nobody stated. The shape of those files is under templates/component/ instead, for
// the writer to copy. Until they are written, check-spec and the gates refuse the folder and
// name what is missing.
import { lstatSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GOALS_FILE, WORLD_FILE } from "../spec/sentences.ts";

export type StarterFile = {
  /** Relative to the component folder. */
  readonly path: string;
  /** What the person puts into it, for the line the tool prints. */
  readonly holds: string;
};

export const STARTER_FILES: readonly StarterFile[] = [
  { path: GOALS_FILE, holds: "the goals in the person's words, one line each: `N. <sentence>`" },
  { path: WORLD_FILE, holds: "what the outside world promises, one line each: `- <sentence>`" },
];

export type Created =
  | { readonly ok: true; readonly files: readonly string[] }
  /** 1: there is something at that place already. 2: the folder could not be made. */
  | { readonly ok: false; readonly code: 1 | 2; readonly problem: string };

function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes `<componentsDir>/<name>/` with the starter files, each empty. Refuses when anything is
 * at that place already, a broken link included, so no file of an existing component is ever
 * touched. The caller has checked that `name` is a component name and that `componentsDir` exists.
 */
export function createComponent(componentsDir: string, name: string): Created {
  const dir = join(componentsDir, name);
  if (exists(dir)) return { ok: false, code: 1, problem: `${name} is there already; nothing was changed` };
  try {
    // Not recursive: if another process made the folder in between, this fails and its files stay untouched.
    mkdirSync(dir);
  } catch {
    return { ok: false, code: 2, problem: `the folder ${name} could not be made in the components folder` };
  }
  const files: string[] = [];
  try {
    for (const file of STARTER_FILES) {
      writeFileSync(join(dir, file.path), "", { flag: "wx" });
      files.push(file.path);
    }
  } catch {
    // The folder is ours and holds only what was written a moment ago: half a starter is worse than none.
    rmSync(dir, { recursive: true, force: true });
    return { ok: false, code: 2, problem: `the starter files of ${name} could not be written; the folder was removed again` };
  }
  return { ok: true, files };
}
