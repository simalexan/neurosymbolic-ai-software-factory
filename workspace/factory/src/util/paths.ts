// Deterministic file listing. Never rely on directory order; always sort, and never with localeCompare.
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** Total order on strings by UTF-16 code unit. Locale independent. Same as Array.prototype.sort's default. */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Every regular file under `root/dir`, as root-relative paths with forward slashes, sorted by
 * code unit over the WHOLE relative path. Dot-entries and node_modules are skipped; symlinks are
 * neither followed nor listed.
 */
export function listFiles(root: string, dir: string, keep: (relPath: string) => boolean = () => true): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const childRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(childRel);
      else if (entry.isFile() && keep(childRel)) out.push(childRel);
    }
  };
  walk(dir);
  return out.sort(compareCodeUnits);
}
