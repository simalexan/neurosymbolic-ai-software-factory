// Lists what a component folder holds and reports everything the closed world does not allow.
// The gate copies only the listed files into its build tree, so a file this listing refuses can
// never be compiled; reporting it keeps the folder honest for people and for in-place builds.
import { lstatSync, readdirSync, type Dirent } from "node:fs";
import { join } from "node:path";
import type { Manifest } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { ALLOWED_FOLDERS, classifyPath, IGNORED_BUILD_FILE, mayBeFrozen, refusal, type FileKind } from "./closed-world.ts";
import { printable } from "./control-chars.ts";
import { isSafeRelativePath } from "./safe-path.ts";

export type ComponentFile = { path: string; kind: FileKind; leanModule: string | null };

/** A name read from disk can hold anything; a problem line must stay one printable line. */
function show(path: string): string {
  return isSafeRelativePath(path) ? path : printable(JSON.stringify(path));
}

/**
 * Every allowed file under `dir`, sorted by path, and one problem line for each thing that is not
 * allowed: a symlink, an unknown file or folder, lakefile.lean, a lean-toolchain, a .lean file
 * outside the allowed set, two paths that differ only by case.
 * `.lake/` and every other dot-entry are skipped unread, and so is `lake-manifest.json` in the
 * component folder itself: both are what a build in place leaves behind, and neither is ever
 * listed, so no gate, no freeze and no lakefile check reads or copies them. A path listed in `manifest.frozen` is
 * reported as frozen when the closed world lets it be frozen. Missing files are not this
 * function's business: the frozen check, the build and the audit each miss what they need.
 */
export function listComponentFiles(dir: string, manifest: Pick<Manifest, "frozen">): { files: ComponentFile[]; problems: string[] } {
  const files: ComponentFile[] = [];
  const problems: string[] = [];
  const frozen = new Set(manifest.frozen.filter(mayBeFrozen));

  try {
    if (!lstatSync(dir).isDirectory()) return { files, problems: ["the component folder is not a folder (or is a symlink)"] };
  } catch {
    return { files, problems: ["the component folder does not exist"] };
  }

  const walk = (rel: string): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(rel === "" ? dir : join(dir, rel), { withFileTypes: true });
    } catch {
      problems.push(`cannot list the folder: ${rel === "" ? "." : show(rel)}`);
      return;
    }
    entries.sort((a, b) => compareCodeUnits(a.name, b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      // Passed over before its kind is looked at: whatever it is, it is not read.
      if (rel === "" && entry.name === IGNORED_BUILD_FILE) continue;
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isSymbolicLink()) {
        problems.push(`symlink: ${show(path)}`);
      } else if (entry.isDirectory()) {
        if (ALLOWED_FOLDERS.includes(path)) walk(path);
        else problems.push(`unknown folder: ${show(path)}/`);
      } else if (entry.isFile()) {
        const known = classifyPath(path);
        if (known === null) problems.push(isSafeRelativePath(path) ? refusal(path) : `unknown file: ${show(path)}`);
        else files.push({ path, kind: frozen.has(path) ? "frozen" : known.kind, leanModule: known.leanModule });
      } else {
        problems.push(`not a regular file: ${show(path)}`);
      }
    }
  };
  walk("");

  files.sort((a, b) => compareCodeUnits(a.path, b.path));
  problems.push(...caseTwins(files.map((file) => file.path)));
  return { files, problems };
}

/**
 * One problem line per path that equals an earlier one when case is ignored. Certs/Q1_all.lean
 * and Certs/q1_all.lean are two files on Linux and one on a Mac: the same folder must mean the
 * same thing on both.
 */
export function caseTwins(paths: readonly string[]): string[] {
  const problems: string[] = [];
  const byFoldedCase = new Map<string, string>();
  for (const path of paths) {
    const folded = path.toLowerCase();
    const earlier = byFoldedCase.get(folded);
    if (earlier === undefined) byFoldedCase.set(folded, path);
    else problems.push(`two files differ only by case: ${earlier} and ${path}`);
  }
  return problems;
}
