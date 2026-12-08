// The scratch directory for hermetic build trees, gate logs, verdict files and reader bundles.
// One module reads it, so the gate, the guard hook and the commands always agree on the path.
import { resolve } from "node:path";

export const DEFAULT_TRANSIENT_DIR = "/tmp/lean-factory";

/** FACTORY_TRANSIENT_DIR when it is set to an absolute path, otherwise the default. */
export function transientDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const value = env["FACTORY_TRANSIENT_DIR"];
  if (value === undefined || value === "" || !value.startsWith("/")) return DEFAULT_TRANSIENT_DIR;
  return resolve(value);
}
