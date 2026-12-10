// Every way one path can be read, so that two spellings of the same file compare equal.
//
// CLAIM. `pathForms(cwd, path)` holds (1) the path with `.` and `..` folded as text, (2) that path
// with every symlink resolved, and (3) the path with symlinks resolved segment by segment the way
// the kernel walks it, where `link/..` is the parent of what the link points at. A tool that
// normalises first opens (2); a shell that hands the text to the kernel opens (3).
//
// ASSUMPTIONS. The file system does not change between this reading and the tool's own. Comparison
// ignores letter case and Unicode composition, as a Mac does; on a case-sensitive file system that
// only makes the guard refuse a little more.
import { lstatSync, readlinkSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** More links than any real path has; a loop stops here and the kernel refuses it anyway. */
const LINK_BUDGET = 64;

function segmentsOf(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "" && segment !== ".");
}

/** The path the kernel reaches from an absolute path. A part that does not exist is kept as written. */
export function physical(absolute: string): string {
  let pending = segmentsOf(absolute);
  let real = "/";
  let budget = LINK_BUDGET;
  while (pending.length > 0) {
    const segment = pending[0] ?? "";
    pending = pending.slice(1);
    if (segment === "..") {
      real = dirname(real);
      continue;
    }
    const next = join(real, segment);
    let link: string | null = null;
    try {
      if (lstatSync(next).isSymbolicLink()) link = readlinkSync(next);
    } catch {
      link = null;
    }
    if (link === null || budget === 0) {
      real = next;
      continue;
    }
    budget -= 1;
    if (isAbsolute(link)) real = "/";
    pending = [...segmentsOf(link), ...pending];
  }
  return real;
}

/** The forms of `path` read from `cwd`: as text, with links resolved, and as the kernel walks it. No repeats. */
export function pathForms(cwd: string, path: string): string[] {
  const lexical = resolve(cwd, path);
  const raw = isAbsolute(path) ? path : `${cwd}/${path}`;
  return [...new Set([lexical, physical(lexical), physical(raw)])];
}

/** What two paths are compared by: composed Unicode, lower case. */
export function fold(path: string): string {
  return path.normalize("NFC").toLowerCase();
}

/** True when `child` is `parent` or lies under it. */
export function isInside(child: string, parent: string): boolean {
  const c = fold(child);
  const p = fold(parent);
  return c === p || c.startsWith(p.endsWith("/") ? p : `${p}/`);
}

/** True when some form of the child lies inside some form of the parent. For rules that refuse. */
export function anyInside(children: readonly string[], parents: readonly string[]): boolean {
  return children.some((child) => parents.some((parent) => isInside(child, parent)));
}

/** True when every form of the child lies inside some form of the parent. For rules that allow. */
export function everyInside(children: readonly string[], parents: readonly string[]): boolean {
  return children.length > 0 && children.every((child) => parents.some((parent) => isInside(child, parent)));
}

/** True when both paths exist and are one file on disk: the same link target or a hard link. */
export function sameFileOnDisk(a: string, b: string): boolean {
  try {
    const first = statSync(a, { bigint: true });
    const second = statSync(b, { bigint: true });
    return first.dev === second.dev && first.ino === second.ino;
  } catch {
    return false;
  }
}

/** True when some segment of the path is `name`, compared as paths are. */
export function hasSegment(path: string, name: string): boolean {
  return fold(path).split("/").includes(fold(name));
}
