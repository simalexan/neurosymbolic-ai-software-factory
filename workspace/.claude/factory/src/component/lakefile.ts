// The one text a component's lakefile.toml may have. The gate writes this text into its build tree
// and requires the file in the component folder to equal it byte for byte, so nobody has to decide
// which Lake fields are safe: buildDir, leanOptions, moreLeanArgs, plugins and silently ignored
// keys are all ruled out by not being in the text. The one argument the text does pass to Lean
// is a fixed memory cap.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareCodeUnits } from "../util/paths.ts";
import type { ComponentFile } from "./files.ts";
import { isLeanName } from "./lean-name.ts";
import { everyGateModule } from "./modules.ts";
import { readTextFile } from "./read-text.ts";
import { isComponentName } from "./workspace.ts";

export const LAKEFILE_NAME = "lakefile.toml";
/** The library every component builds: `lake build Component`. */
export const LIBRARY_TARGET = "Component";
export const KIT_PACKAGE = "factory";
export const KIT_LIBRARY = "Factory";
/** From components/<name>/ to the kit library. The gate's build tree reproduces this layout. */
export const KIT_PATH_FROM_COMPONENT = "../../.claude/factory/lean";
/**
 * The memory cap of each Lean process that compiles a module of the component, in megabytes:
 * `lean -M 4096`. The kit library's own lakefile carries the same line for its modules.
 *
 * What it does, as measured on Lake 5.0.0 and Lean 4.36.0 (tests/lean/gate/memory-cap.test.ts):
 * Lake passes the two words to every `lean` it starts for the library, and a module whose proof
 * needs more ends with the positioned error `(kernel) excessive memory consumption detected` and
 * a failed build. The cap counts Lean's own heap and is looked at from time to time, so a
 * process is stopped a few hundred megabytes past it, not at it; the library files Lean maps
 * (about 0.4 GB) do not count. It is per process: Lake compiles modules side by side, and the
 * build as a whole is not capped.
 *
 * Why `weakLeanArgs` and not `moreLeanArgs`: the two reach `lean` the same way, and the weak ones
 * stay out of Lake's build trace. The gate builds in an empty tree, so nothing rests on the trace.
 */
export const LEAN_MEMORY_CAP_MB = 4096;

/**
 * The Lake package name of a component. Not the bare component name: a component called
 * "factory" would then carry the kit package's name, and Lake drops the dependency without a
 * word (seen on Lake 5.0.0: "unknown module prefix 'Factory'").
 */
export function lakePackageName(component: string): string {
  return `component-${component}`;
}

/**
 * The exact text of components/<component>/lakefile.toml for the given modules. The order of
 * `modules` does not matter; the text lists them sorted, one per line.
 *
 * What the text makes Lake do (checked by tests/lean/component): `lake build Component` compiles
 * each listed module, and a .lean file that is not listed is not compiled; a listed module that
 * imports one fails to build. One exception: a file under a folder named after a listed module
 * (Spec/Extra.lean) is compiled when a listed module imports it. The closed world allows no such
 * folder. An empty list gives `roots = []`: Lake then builds nothing and exits 0, so a caller
 * must not read a successful build of no modules as a pass.
 *
 * Throws on a name that is not a component name or a Lean name, on a duplicate, and on a module
 * under the kit's prefix: none of these can come from a listed component folder.
 */
export function renderLakefile(component: string, modules: readonly string[]): string {
  if (!isComponentName(component)) throw new TypeError("renderLakefile: not a component name");
  const sorted = [...modules].sort(compareCodeUnits);
  sorted.forEach((name, index) => {
    if (!isLeanName(name)) throw new TypeError("renderLakefile: a module is not a Lean name");
    if (name === KIT_LIBRARY || name.startsWith(`${KIT_LIBRARY}.`)) throw new TypeError(`renderLakefile: module ${name} is under the kit's prefix`);
    if (index > 0 && sorted[index - 1] === name) throw new TypeError(`renderLakefile: module ${name} is listed twice`);
  });
  const roots = sorted.length === 0 ? "[]" : `[\n${sorted.map((name) => `  "${name}",\n`).join("")}]`;
  return [
    `name = "${lakePackageName(component)}"`,
    `defaultTargets = ["${LIBRARY_TARGET}"]`,
    "",
    "[[require]]",
    `name = "${KIT_PACKAGE}"`,
    `path = "${KIT_PATH_FROM_COMPONENT}"`,
    "",
    "[[lean_lib]]",
    `name = "${LIBRARY_TARGET}"`,
    `roots = ${roots}`,
    `weakLeanArgs = ["-M", "${LEAN_MEMORY_CAP_MB}"]`,
    "",
  ].join("\n");
}

/**
 * The text the lakefile.toml in the component folder must have: every Lean module present, which
 * is the evidence gate's list together with the connect gate's. A gate builds with its own list
 * (renderLakefile with componentModules(files, gate)); this one is for the folder, so an in-place
 * build and an editor see every module.
 */
export function folderLakefile(component: string, files: readonly ComponentFile[]): string {
  return renderLakefile(component, everyGateModule(files));
}

/** Whether lakefile.toml in `dir` is byte-identical to folderLakefile. */
export function checkLakefile(dir: string, component: string, files: readonly ComponentFile[]): { ok: boolean; detail: string } {
  const expected = folderLakefile(component, files);
  const found = readTextFile(join(dir, LAKEFILE_NAME), LAKEFILE_NAME);
  if (found.kind === "absent") return { ok: false, detail: `${LAKEFILE_NAME} is missing` };
  if (found.kind === "problem") return { ok: false, detail: found.problem };
  if (found.text !== expected) return { ok: false, detail: `${LAKEFILE_NAME} differs from the generated text` };
  return { ok: true, detail: `${LAKEFILE_NAME} is the generated text` };
}

/**
 * Makes lakefile.toml in `dir` the generated text. Refuses to write through a symlink or over
 * anything that is not a regular file. `changed` is false when the file already had the text.
 */
export function writeLakefile(dir: string, component: string, files: readonly ComponentFile[]): { ok: boolean; changed: boolean; detail: string } {
  const expected = folderLakefile(component, files);
  const found = readTextFile(join(dir, LAKEFILE_NAME), LAKEFILE_NAME);
  if (found.kind === "problem") return { ok: false, changed: false, detail: found.problem };
  if (found.kind === "text" && found.text === expected) return { ok: true, changed: false, detail: `${LAKEFILE_NAME} already is the generated text` };
  try {
    writeFileSync(join(dir, LAKEFILE_NAME), expected);
  } catch {
    return { ok: false, changed: false, detail: `${LAKEFILE_NAME} cannot be written` };
  }
  return { ok: true, changed: true, detail: `wrote ${LAKEFILE_NAME}` };
}
