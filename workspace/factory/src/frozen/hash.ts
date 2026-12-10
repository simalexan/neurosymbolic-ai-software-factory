// SHA-256 over raw bytes, as lowercase hex. The same digest `shasum -a 256` prints.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";

export function sha256OfBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * The digest of the file at `path`. Throws when the path is missing or is not a regular file.
 * A symlink is refused, not followed: a hash that says "this file" must not be the hash of
 * whatever the link points at today.
 */
export function sha256OfFile(path: string): string {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error("sha256OfFile: the path is a symlink");
  if (!stat.isFile()) throw new Error("sha256OfFile: the path is not a regular file");
  return sha256OfBytes(readFileSync(path));
}
