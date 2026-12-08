// The `kernel-independent` check, run only with --paranoid: the component's constants, closed
// under everything they depend on, are exported by the gate's own exporter and re-checked by the
// kernels the toolchain ships besides Lean's own (lean4lean, nanoda, con-leche, con-ron).
//
// Lake's `check` command sandboxes those kernels with Linux bubblewrap. Where there is none (macOS)
// the gate has to pass --inadvisably-no-sandbox, and the check line says so every time.
import { join } from "node:path";
import type { Check } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { count, oneLine, type Scrub } from "./detail.ts";
import { readExport } from "./export-reader.ts";
import { outputOf, runToolchain, stoppedHow, type Hermetic } from "./hermetic.ts";
import { searchPathEnv } from "./kernel.ts";
import { EXPORTER_FILE, type KitRead } from "./kit-files.ts";
import { writeExporter } from "./build.ts";
import { ALLOWED_AXIOMS, LEAN_COMMIT, PARANOID_KERNELS, TIMEOUT_MS } from "./pins.ts";
import type { Tree } from "./tree.ts";

export const SKIPPED_AT_STANDARD = "skipped (standard level)";
export const NO_SANDBOX_FLAG = "--inadvisably-no-sandbox";
const EXPORT_FILE = "export.ndjson";
const EXPORTER = "OwnExport.lean";
const MESSAGE_LIMIT = 300;

/** Lake's sandbox is bubblewrap, which exists on Linux only. */
export function needsNoSandbox(platform: string): boolean {
  return platform !== "linux";
}

/** How the checkers were run, in the words a report can quote. */
export function sandboxNote(platform: string): string {
  return needsNoSandbox(platform)
    ? `run with ${NO_SANDBOX_FLAG}: Lake's sandbox needs Linux bubblewrap, so on this machine the checkers ran without one`
    : "run inside Lake's bubblewrap sandbox";
}

export type LakeCheckReading = { readonly accepted: readonly string[]; readonly rejected: readonly string[]; readonly axioms: readonly string[] | null };

/** What `lake check` printed about each kernel and about axioms. Pure; the text itself is never copied into a verdict. */
export function readLakeCheck(stdout: string): LakeCheckReading {
  const accepted: string[] = [];
  const rejected: string[] = [];
  let axioms: string[] | null = null;
  for (const raw of stdout.split("\n")) {
    const line = raw.trim();
    const yes = /^(.+) kernel accepts the solution$/.exec(line);
    const no = /^(.+) kernel reject(?:s|ed) the solution(?::.*)?$/.exec(line);
    const uses = /^Uses axioms: (.*)$/.exec(line);
    if (yes !== null) accepted.push(yes[1] ?? "");
    else if (no !== null) rejected.push(no[1] ?? "");
    else if (uses !== null) axioms = (uses[1] ?? "").split(",").map((name) => name.trim()).filter((name) => name !== "");
  }
  return { accepted: accepted.sort(compareCodeUnits), rejected: rejected.sort(compareCodeUnits), axioms };
}

/**
 * `modules` are the compiled component modules; `audited` are the theorems whose audit line
 * passed, which must all be in the export. `platform` is process.platform.
 */
export function runIndependentKernels(tree: Tree, hermetic: Hermetic, sysroot: string, kit: KitRead, modules: readonly string[], audited: readonly string[], scrub: Scrub, platform: string): Check {
  const note = sandboxNote(platform);
  const fail = (detail: string): Check => ({ id: "kernel-independent", ok: false, detail: `${detail}; ${note}` });
  if (modules.length === 0) return fail("no compiled module to export");
  if (!writeExporter(tree, kit)) return fail(`the gate's exporter ${EXPORTER_FILE} is not among the kit files`);

  const exportPath = join(tree.root, EXPORT_FILE);
  const exported = runToolchain(hermetic, tree.root, ["lean", "--run", join(tree.helper, EXPORTER), exportPath, ...modules], TIMEOUT_MS.exportRun, searchPathEnv(tree, sysroot));
  const exportStopped = stoppedHow(exported);
  if (exportStopped !== null) return fail(`the exporter ${exportStopped}`);
  if (exported.kind !== "exited" || exported.status !== 0) return fail(`the exporter exited ${exported.kind === "exited" ? exported.status : "?"}: ${oneLine(scrub(outputOf(exported).stderr), MESSAGE_LIMIT)}`);

  const summary = readExport(exportPath);
  if ("problem" in summary) return fail(summary.problem);
  if (summary.githash !== LEAN_COMMIT) return fail("the export does not name the pinned Lean commit");
  const missing = [...audited].sort(compareCodeUnits).filter((name) => !summary.theorems.has(name));
  if (missing.length > 0) return fail(`the export does not hold ${count(missing.length, "theorem")} the audit accepted: ${oneLine(missing.join(", "), MESSAGE_LIMIT)}`);
  const strangers = summary.axioms.filter((name) => !ALLOWED_AXIOMS.includes(name));
  if (strangers.length > 0) return fail(`the export declares axioms outside the allow-list: ${oneLine(strangers.join(", "), MESSAGE_LIMIT)}`);

  const args = ["lake", "check", "--from-export", exportPath, "--paranoid", ...(needsNoSandbox(platform) ? [NO_SANDBOX_FLAG] : [])];
  const checked = runToolchain(hermetic, tree.root, args, TIMEOUT_MS.independentKernels);
  const checkStopped = stoppedHow(checked);
  if (checkStopped !== null) return fail(`lake check ${checkStopped}`);
  const reading = readLakeCheck(outputOf(checked).stdout);
  const status = checked.kind === "exited" ? checked.status : -1;
  if (reading.rejected.length > 0) return fail(`rejected by: ${reading.rejected.join(", ")}`);
  if (status === 2) return fail("lake check could not start (exit 2)");
  if (status !== 0) return fail(`lake check exited ${status}`);
  const silent = PARANOID_KERNELS.filter((name) => !reading.accepted.includes(name));
  if (silent.length > 0) return fail(`lake check exited 0 without an "accepts" line from: ${silent.join(", ")}`);
  const foreign = (reading.axioms ?? []).filter((name) => !ALLOWED_AXIOMS.includes(name));
  if (foreign.length > 0) return fail(`lake check names axioms outside the allow-list: ${oneLine(foreign.join(", "), MESSAGE_LIMIT)}`);

  const axioms = summary.axioms.length === 0 ? "no axiom" : `axioms ${summary.axioms.join(", ")}`;
  const holds = audited.length === 0 ? "no theorem passed the audit, so none was looked for in it" : `it holds all ${count(audited.length, "audited theorem")}`;
  return {
    id: "kernel-independent",
    ok: true,
    detail: `the gate exported the ${count(modules.length, "component module")} with everything they depend on (${count(summary.records, "declaration record")}, ${axioms}); ${holds}; accepted by ${PARANOID_KERNELS.join(", ")}; ${note}`,
  };
}
