// The closed world of a component folder: every file it may hold, who writes it, and which Lean
// module it is. Rules only, no file access. A path this table does not know is not allowed.
import { isSafeRelativePath } from "./safe-path.ts";

/** frozen: the person approved it. record: only freeze.ts, read-back.ts and rows.ts write it. written: a writer agent. generated: a tool. */
export type FileKind = "frozen" | "record" | "written" | "generated";

export type PathClass = { readonly kind: FileKind; readonly leanModule: string | null };

const FIXED: Readonly<Record<string, PathClass>> = {
  "goals.md": { kind: "frozen", leanModule: null },
  "world.md": { kind: "frozen", leanModule: null },
  "factory.json": { kind: "frozen", leanModule: null },
  "Spec.lean": { kind: "frozen", leanModule: "Spec" },
  "frozen.sha256": { kind: "record", leanModule: null },
  "approval.json": { kind: "record", leanModule: null },
  "readback.json": { kind: "record", leanModule: null },
  // Behaviour rows: the rows the person answered, and how (bin/rows.ts only).
  "rows.json": { kind: "record", leanModule: null },
  "Bridge.lean": { kind: "written", leanModule: "Bridge" },
  // Each goal decided one history at a time, tied to Spec by theorems the gate names (src/rows/).
  "Check.lean": { kind: "written", leanModule: "Check" },
  "Impl.lean": { kind: "written", leanModule: "Impl" },
  "Proofs.lean": { kind: "written", leanModule: "Proofs" },
  "Verdict.lean": { kind: "written", leanModule: "Verdict" },
  "Wrong.lean": { kind: "written", leanModule: "Wrong" },
  "wrong.json": { kind: "written", leanModule: null },
  "Model.lean": { kind: "written", leanModule: "Model" },
  "model.json": { kind: "written", leanModule: null },
  "tools/model.ts": { kind: "written", leanModule: null },
  "connect/table.json": { kind: "written", leanModule: null },
  "Table.lean": { kind: "generated", leanModule: "Table" },
  // The observed step: written by the production harness (bin/observe.ts), the abstraction's
  // approved hash, the handler generated from the table (bin/connect.ts), and the proofs about it.
  "connect/observed.json": { kind: "generated", leanModule: null },
  "connect/alpha.sha256": { kind: "written", leanModule: null },
  "Observed.lean": { kind: "generated", leanModule: "Observed" },
  "ObservedProofs.lean": { kind: "written", leanModule: "ObservedProofs" },
  "evidence.json": { kind: "generated", leanModule: null },
  "lakefile.toml": { kind: "generated", leanModule: null },
  "REPORT.md": { kind: "generated", leanModule: null },
};

/**
 * The file Lake writes next to a lakefile when it builds in place. In the component folder itself
 * it is ignored exactly like `.lake/`: never listed, so never read, copied, hashed or frozen. A
 * gate builds in its own tree from the listed files and with its own lakefile, so what this file
 * says reaches no verdict. It stays out of the table above on purpose: a path the table does not
 * know cannot be frozen.
 */
export const IGNORED_BUILD_FILE = "lake-manifest.json";

/** The only folders a component may hold. `.lake/` and other dot-entries are ignored, not allowed. */
export const ALLOWED_FOLDERS: readonly string[] = ["Certs", "connect", "connect/contracts", "connect/production", "tools"];

// <question>_<switch or all>. The question comes first and starts with a letter because the stem
// is a Lean identifier; neither id holds an underscore, so the one underscore splits them.
const CERTIFICATE = /^Certs\/([A-Za-z][A-Za-z0-9]*_[A-Za-z0-9]+)\.lean$/;
const CONTRACT_TEST = /^connect\/contracts\/[A-Za-z0-9][A-Za-z0-9._-]*\.test\.ts$/;
// The sample's stand-in for production code and its adapter. A real component keeps both with its
// production code and names the adapter to observe.ts; no gate reads these files.
const PRODUCTION_STAND_IN = /^connect\/production\/[A-Za-z0-9][A-Za-z0-9_-]*\.ts$/;

/** The class of a path relative to the component folder, or null when a component may not hold it. */
export function classifyPath(path: string): PathClass | null {
  if (!isSafeRelativePath(path)) return null;
  if (Object.hasOwn(FIXED, path)) return FIXED[path] ?? null;
  const certificate = CERTIFICATE.exec(path);
  if (certificate !== null) return { kind: "generated", leanModule: `Certs.${certificate[1]}` };
  if (CONTRACT_TEST.test(path)) return { kind: "written", leanModule: null };
  if (PRODUCTION_STAND_IN.test(path)) return { kind: "written", leanModule: null };
  return null;
}

/** A file the person can freeze: one they approve or one a writer wrote. Records and generated files change after approval. */
export function mayBeFrozen(path: string): boolean {
  const known = classifyPath(path);
  return known !== null && (known.kind === "frozen" || known.kind === "written");
}

/** Why a file the table does not know is refused. The three named cases each change what a Lake build means. */
export function refusal(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (name === "lakefile.lean") return `lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): ${path}`;
  if (name === "lean-toolchain") return `a component has no lean-toolchain (the only one is the workspace's): ${path}`;
  if (name.endsWith(".lean")) return `a .lean file outside the allowed set: ${path}`;
  return `unknown file: ${path}`;
}
