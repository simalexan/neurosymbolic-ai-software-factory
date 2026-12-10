// Reads a component folder once and writes what was read into the gate's snapshot folder.
// One walk of the live folder says which files the closed world allows; each file the gate uses
// is then read exactly once. The text checks and the build work on the snapshot only.
import { join } from "node:path";
import { listComponentFiles, type ComponentFile } from "../component/files.ts";
import { MANIFEST_FILE, readManifest } from "../component/manifest.ts";
import { TABLE_JSON } from "../connect/table-format.ts";
import { ALPHA_APPROVAL } from "../connect/observed-check.ts";
import { OBSERVED_JSON } from "../connect/observed-format.ts";
import { FROZEN_FILE } from "../frozen/frozen-file.ts";
import { APPROVAL_FILE } from "../readback/approval.ts";
import type { GateName } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { readInput, type InputFile } from "./inputs.ts";
import { writeInto } from "./tree.ts";

/**
 * The files both gates read whatever the manifest says. approval.json is among them for the
 * `approval` check, and connect/table.json for the `table` check; a component without a table
 * simply has no such file to read.
 */
const ALWAYS_READ: readonly string[] = [MANIFEST_FILE, "goals.md", "world.md", FROZEN_FILE, APPROVAL_FILE, "lakefile.toml", "wrong.json", TABLE_JSON];
const MODEL_FILE = "model.json";

/**
 * Whether a gate reads this file before it knows the manifest. Every Lean file is read by every
 * gate, because every gate scans every Lean file. model.json is read by the evidence gate only;
 * connect/observed.json and connect/alpha.sha256 by the connect gate only (the second is read by
 * every gate once factory.json freezes it).
 * Files a gate never looks at (REPORT.md, evidence.json, readback.json, tools/, the contract
 * tests) are not inputs, so writing a report does not change a verdict's input hash, and what
 * evidence.json claims can reach no check. The paths the manifest freezes are added once the
 * manifest is read.
 */
export function readByGate(path: string, gate: GateName): boolean {
  return path.endsWith(".lean") || ALWAYS_READ.includes(path) || (gate === "evidence" && path === MODEL_FILE) || (gate === "connect" && (path === OBSERVED_JSON || path === ALPHA_APPROVAL));
}

export function componentLabel(component: string, path: string): string {
  return `components/${component}/${path}`;
}

export type ComponentRead = {
  /** Every file the closed world allows that the live folder held at the walk, sorted by path. */
  readonly listed: readonly ComponentFile[];
  /** What the walk found that a component may not hold. */
  readonly walkProblems: readonly string[];
  /** Files that were listed and then could not be read. */
  readonly readProblems: readonly string[];
  /** The files read, by path relative to the component folder. The snapshot holds exactly these. */
  readonly files: ReadonlyMap<string, InputFile>;
};

/** Walks `liveDir` once, reads each file this gate uses once, and writes the bytes read into `snapshotDir`. */
export function readComponent(liveDir: string, component: string, gate: GateName, snapshotDir: string): ComponentRead {
  const walk = listComponentFiles(liveDir, { frozen: [] });
  const files = new Map<string, InputFile>();
  const readProblems: string[] = [];
  const take = (path: string): void => {
    if (files.has(path)) return;
    const read = readInput(join(liveDir, path), componentLabel(component, path));
    if ("problem" in read) {
      readProblems.push(read.problem);
      return;
    }
    files.set(path, read.file);
    writeInto(snapshotDir, path, read.file.bytes);
  };

  const listed = [...walk.files].sort((a, b) => compareCodeUnits(a.path, b.path));
  for (const file of listed) {
    if (readByGate(file.path, gate)) take(file.path);
  }
  // The manifest is read from the snapshot, so the frozen list comes from the same bytes every later check sees.
  const manifest = readManifest(snapshotDir);
  if (manifest.ok) {
    const present = new Set(listed.map((file) => file.path));
    for (const path of [...manifest.value.frozen].sort(compareCodeUnits)) {
      if (present.has(path)) take(path);
    }
  }
  return { listed, walkProblems: walk.problems, readProblems, files };
}

/** Whether the live folder still lists what the first walk listed; one problem line per difference. */
export function listingChanges(liveDir: string, before: ComponentRead): string[] {
  const walk = listComponentFiles(liveDir, { frozen: [] });
  const then = new Set(before.listed.map((file) => file.path));
  const now = new Set(walk.files.map((file) => file.path));
  const problems: string[] = [];
  for (const path of [...now].sort(compareCodeUnits)) {
    if (!then.has(path)) problems.push(`${path} appeared in the component folder while the gate ran`);
  }
  for (const path of [...then].sort(compareCodeUnits)) {
    if (!now.has(path)) problems.push(`${path} left the component folder while the gate ran`);
  }
  const known = new Set(before.walkProblems);
  for (const problem of walk.problems) {
    if (!known.has(problem)) problems.push(`the component folder changed while the gate ran: ${problem}`);
  }
  return problems;
}
