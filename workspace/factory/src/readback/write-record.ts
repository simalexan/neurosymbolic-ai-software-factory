// Writes one record file of a component (readback.json, approval.json, frozen.sha256) so that a
// reader sees the old text or the new one, never half of either: the text goes to a hidden
// neighbour first and is renamed into place.
import { lstatSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Null when written, otherwise why not, as one line that names the file and never the folder. */
export function writeRecordFile(dir: string, name: string, text: string): string | null {
  const target = join(dir, name);
  try {
    // A record is a regular file or nothing. Through a link the text would land somewhere else.
    if (!lstatSync(target).isFile()) return `${name} is not a regular file, so it was not written`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== "ENOENT") return `${name} cannot be written`;
  }
  // A dot-entry: the closed-world listing skips it, so a crash here leaves nothing the gate refuses.
  const draft = join(dir, `.${name}.draft`);
  try {
    rmSync(draft, { force: true });
    writeFileSync(draft, text, { flag: "wx" });
    renameSync(draft, target);
  } catch {
    rmSync(draft, { force: true });
    return `${name} cannot be written`;
  }
  return null;
}

/** Removes a record file. True when something was there. A link is removed as a link, never followed. */
export function removeRecordFile(dir: string, name: string): boolean {
  const target = join(dir, name);
  try {
    lstatSync(target);
  } catch {
    return false;
  }
  rmSync(target, { force: true });
  return true;
}
