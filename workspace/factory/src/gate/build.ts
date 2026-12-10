// The `build` check: the hermetic build the lake scout tried and found to hold, from bytes the
// gate holds. The build tree gets the kit library's sources, the component's Lean modules for
// this gate, a lean-toolchain and a lakefile the gate writes itself. Nothing is copied from a
// .lake folder, no lake-manifest.json is carried over, and the component's own lakefile.toml is
// never used.
import { join } from "node:path";
import type { ComponentFile } from "../component/files.ts";
import { LIBRARY_TARGET, renderLakefile } from "../component/lakefile.ts";
import type { Check } from "../types.ts";
import { compareCodeUnits, listFiles } from "../util/paths.ts";
import type { ComponentRead } from "./component-inputs.ts";
import { count, oneLine, type Scrub } from "./detail.ts";
import { buildMessages, firstBuildProblem, memoryCapFiles, OVER_MEMORY_CAP, showBuildMessage, type BuildMessage } from "./first-error.ts";
import { outputOf, runToolchain, stoppedHow, type Hermetic } from "./hermetic.ts";
import { EXPORTER_FILE, KIT_AUDIT_DIR, KIT_HELPER_DIR, KIT_LIBRARY_DIR, kitPath, type KitRead } from "./kit-files.ts";
import { TIMEOUT_MS, TOOLCHAIN_FILE_TEXT } from "./pins.ts";
import { compiledDir, writeInto, type Tree } from "./tree.ts";

export const LAKE_BUILD_FLAGS: readonly string[] = ["--wfail", "--keep-toolchain", "--no-ansi"];
const MESSAGE_LIMIT = 400;

/** `Certs/Q1_all.lean` is the module `Certs.Q1_all`. */
function moduleOfPath(path: string): string {
  return path.slice(0, -".lean".length).split("/").join(".");
}

/** The kit library's modules, from its source files: `lean/Factory/Basic.lean` is `Factory.Basic`. */
export function kitLibraryModules(kit: KitRead): string[] {
  return kit.files
    .map(kitPath)
    .filter((path) => path.startsWith(`${KIT_LIBRARY_DIR}/`) && path.endsWith(".lean"))
    .map((path) => moduleOfPath(path.slice(KIT_LIBRARY_DIR.length + 1)))
    .sort(compareCodeUnits);
}

/**
 * Writes the build tree from memory: the workspace's layout with the pinned lean-toolchain, the
 * kit library, the component's Lean modules for this gate and the generated lakefile.
 * The auditor and the exporter are not written yet; see writeAuditorSources and writeExporter.
 */
export function writeBuildTree(tree: Tree, component: string, modules: readonly string[], files: readonly ComponentFile[], read: ComponentRead, kit: KitRead): void {
  writeInto(tree.ws, "lean-toolchain", TOOLCHAIN_FILE_TEXT);
  for (const file of kit.files) {
    const path = kitPath(file);
    if (path.startsWith(`${KIT_LIBRARY_DIR}/`)) writeInto(tree.library, path.slice(KIT_LIBRARY_DIR.length + 1), file.bytes);
  }
  const wanted = new Set(modules);
  for (const file of files) {
    if (file.leanModule === null || !wanted.has(file.leanModule)) continue;
    const input = read.files.get(file.path);
    if (input !== undefined) writeInto(tree.component, file.path, input.bytes);
  }
  writeInto(tree.component, "lakefile.toml", renderLakefile(component, modules));
}

/**
 * Writes the auditor's sources from memory. Called after the component is compiled and just
 * before the auditor is built, so nothing that ran during the component's build ever had the
 * auditor's sources in front of it.
 */
export function writeAuditorSources(tree: Tree, kit: KitRead): void {
  for (const file of kit.files) {
    const path = kitPath(file);
    if (path.startsWith(`${KIT_AUDIT_DIR}/`)) writeInto(tree.auditor, path.slice(KIT_AUDIT_DIR.length + 1), file.bytes);
  }
}

/** Writes the gate's exporter from memory, just before it is run. False when the kit holds none. */
export function writeExporter(tree: Tree, kit: KitRead): boolean {
  const exporter = kit.files.find((file) => kitPath(file) === EXPORTER_FILE);
  if (exporter === undefined) return false;
  writeInto(tree.helper, EXPORTER_FILE.slice(KIT_HELPER_DIR.length + 1), exporter.bytes);
  return true;
}

/** The modules that have a compiled file under a package's build folder, sorted; empty when there is none. */
export function compiledModules(packageDir: string): string[] {
  try {
    return listFiles(compiledDir(packageDir), "", (path) => path.endsWith(".olean"))
      .map((path) => path.slice(0, -".olean".length).split("/").join("."))
      .sort(compareCodeUnits);
  } catch {
    return [];
  }
}

export type BuildResult = {
  readonly check: Check;
  /** The kit modules Lake compiled: all of them when a component module imports the library, none otherwise. */
  readonly kitCompiled: readonly string[];
  /** Every positioned message of a failed build, scrubbed; empty when it passed. The rows step reads them to leave out a row that no longer compiles. */
  readonly messages: readonly BuildMessage[];
};

/**
 * Runs `lake build Component` in the tree's component folder and then looks at what the build
 * left: exactly the modules the gate asked for, and of the kit library nothing but its own
 * modules. A compiled file nobody asked for means something wrote into the build folder.
 */
export function runBuild(tree: Tree, hermetic: Hermetic, scrub: Scrub, modules: readonly string[], kitModules: readonly string[]): BuildResult {
  const fail = (detail: string, messages: readonly BuildMessage[] = []): BuildResult => ({ check: { id: "build", ok: false, detail }, kitCompiled: [], messages });
  const result = runToolchain(hermetic, tree.component, ["lake", "build", LIBRARY_TARGET, ...LAKE_BUILD_FLAGS], TIMEOUT_MS.build);
  const how = stoppedHow(result);
  if (how !== null) return fail(`lake build ${how}`);
  const status = result.kind === "exited" ? result.status : -1;
  if (status !== 0) {
    const log = scrub(outputOf(result).stdout);
    // Told apart first: at the cap the line and the wording of the error change from run to run, the file does not.
    const messages = buildMessages(log);
    const overCap = memoryCapFiles(log)[0];
    if (overCap !== undefined) return fail(`${overCap}: Lean stopped at the memory cap the lakefile gives each Lean process (${OVER_MEMORY_CAP}); a certificate this large needs the chunked shape`, messages);
    const problem = firstBuildProblem(log);
    if (problem.first === null) return fail(`lake build exited ${status} and named no file, line and column`, messages);
    const counts = problem.errors > 0 ? count(problem.errors, "error") : count(problem.warnings, "warning");
    return fail(`${counts}; first: ${oneLine(showBuildMessage(problem.first), MESSAGE_LIMIT)}`, messages);
  }

  const built = compiledModules(tree.component);
  const wanted = [...modules].sort(compareCodeUnits);
  const missing = wanted.filter((name) => !built.includes(name));
  const extra = built.filter((name) => !wanted.includes(name));
  if (missing.length > 0) return fail(`lake build exited 0 and left no compiled file for: ${missing.join(", ")}`);
  if (extra.length > 0) return fail(`the build folder holds compiled modules the gate did not ask for: ${oneLine(extra.join(", "), MESSAGE_LIMIT)}`);
  const kitCompiled = compiledModules(tree.library);
  const foreign = kitCompiled.filter((name) => !kitModules.includes(name));
  if (foreign.length > 0) return fail(`the kit library's build folder holds modules that are not the kit's: ${oneLine(foreign.join(", "), MESSAGE_LIMIT)}`);

  const names = wanted.length <= 12 ? `: ${wanted.join(", ")}` : "";
  const kitPart = kitCompiled.length === 0 ? "the kit library is not imported" : `the kit library with ${count(kitCompiled.length, "module")}`;
  return { check: { id: "build", ok: true, detail: `compiled ${count(wanted.length, "module")} in a fresh tree from the files read${names}; ${kitPart}` }, kitCompiled, messages: [] };
}

/** Builds the auditor from the kit's sources in the tree. Null when it built; otherwise why not. */
export function buildAuditor(tree: Tree, hermetic: Hermetic, scrub: Scrub): string | null {
  const result = runToolchain(hermetic, tree.auditor, ["lake", "build", "auditor", ...LAKE_BUILD_FLAGS], TIMEOUT_MS.auditorBuild);
  const how = stoppedHow(result);
  if (how !== null) return `the auditor's build ${how}`;
  if (result.kind === "exited" && result.status === 0) return null;
  const problem = firstBuildProblem(scrub(outputOf(result).stdout));
  return problem.first === null ? "the auditor did not build" : `the auditor did not build: ${oneLine(showBuildMessage(problem.first), MESSAGE_LIMIT)}`;
}

export function auditorBinary(tree: Tree): string {
  return join(tree.auditor, ".lake", "build", "bin", "auditor");
}
