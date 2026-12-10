// A scratch tree for the rows tool and the probe, built the way `make build` builds: the
// component's files are read once, every Lean file of the folder is scanned first, and nothing
// the scan refuses is compiled; the tree is a fresh one under <transient>/build/, never
// components/. On top of the component's own modules the caller may add a generated module
// (Rows.lean, ProbeCex.lean), scanned like a written file, and run one driver: a kit-written
// `main`, run with `lean --run` inside the tree. The driver is never a component file, so the
// component's files stay free of `#eval`.
//
// NOTHING HERE IS A VERDICT. A driver's output is the tool's claim, held in memory and never
// written to a file; a compiled module says only that Lean compiled it. What counts is a theorem
// the gate audits.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderLakefile } from "../component/lakefile.ts";
import { kitLibraryModules, runBuild, writeBuildTree } from "../gate/build.ts";
import { readComponent } from "../gate/component-inputs.ts";
import { firstOf, scrubber, type Scrub } from "../gate/detail.ts";
import type { BuildMessage } from "../gate/first-error.ts";
import { outputOf, runToolchain, stoppedHow } from "../gate/hermetic.ts";
import { readInput, textOf } from "../gate/inputs.ts";
import { checkKit, readKit, type KitRead } from "../gate/kit-files.ts";
import type { GatePaths } from "../gate/run-gate.ts";
import { scanCheck, snapshotFiles } from "../gate/text-checks.ts";
import { checkToolchain } from "../gate/toolchain.ts";
import { createTree, hermeticOf, removeTree, type Tree } from "../gate/tree.ts";
import { scanLean } from "../scan/scan-lean.ts";
import type { Check } from "../types.ts";

export type Extra = { readonly module: string; readonly text: string };

export type Scratch = {
  readonly ok: boolean;
  /** `ok <id> …` / `FAIL <id> …` lines: read, scan, toolchain, kit, build. */
  readonly lines: readonly string[];
  readonly tree: Tree;
  readonly scrub: Scrub;
  readonly paths: GatePaths;
  readonly kit: KitRead | null;
  readonly component: string;
  /** The modules the last build compiled. */
  readonly modules: readonly string[];
  /** Every positioned message of the last build when it failed: for mapping errors in a generated module back to its rows. */
  readonly messages: readonly BuildMessage[];
};

function line(check: Check): string {
  return `${check.ok ? "ok" : "FAIL"} ${check.id} ${check.detail}`;
}

/** A generated module is scanned as a written file: its text comes from records, and records are data. */
function scanExtra(extra: Extra): string | null {
  const first = scanLean(extra.text, "written")[0];
  return first === undefined ? null : `generated ${extra.module}.lean:${first.line}:${first.column} ${first.rule} ${first.message}`;
}

/** Writes a generated module and the lakefile over what the tree holds, then builds. */
function build(scratch: Scratch, extras: readonly Extra[], modules: readonly string[]): Scratch {
  if (scratch.kit === null) return { ...scratch, ok: false };
  for (const extra of extras) {
    const problem = scanExtra(extra);
    if (problem !== null) return { ...scratch, ok: false, lines: [...scratch.lines, line({ id: "scan", ok: false, detail: problem })] };
    writeFileSync(join(scratch.tree.component, `${extra.module.split(".").join("/")}.lean`), extra.text);
  }
  writeFileSync(join(scratch.tree.component, "lakefile.toml"), renderLakefile(scratch.component, modules));
  const built = runBuild(scratch.tree, hermeticOf(scratch.tree, scratch.paths.elanHome), scratch.scrub, modules, kitLibraryModules(scratch.kit));
  return { ...scratch, ok: built.check.ok, lines: [...scratch.lines, line(built.check)], modules, messages: built.messages };
}

/**
 * Builds the modules of `wanted` that the folder holds, plus the extras, in a fresh tree.
 * Throws only when the tree cannot be made. The caller drops the tree with `dropScratch`.
 */
export function buildScratch(component: string, paths: GatePaths, wanted: readonly string[], extras: readonly Extra[] = []): Scratch {
  const tree = createTree(paths.transient, component);
  const scrub = scrubber([{ path: tree.root, word: "<tree>" }, { path: paths.elanHome, word: "<elan>" }]);
  const start: Scratch = { ok: false, lines: [], tree, scrub, paths, kit: null, component, modules: [], messages: [] };
  const stop = (lines: readonly string[]): Scratch => ({ ...start, lines });
  const read = readComponent(join(paths.components, component), component, "evidence", tree.snapshot);
  if (read.readProblems.length > 0) return stop([line({ id: "read", ok: false, detail: firstOf([...read.readProblems]) })]);
  const scan = scanCheck(read);
  if (!scan.ok) return stop([line(scan)]);
  const hermetic = hermeticOf(tree, paths.elanHome);
  const pin = readInput(join(paths.workspace, "lean-toolchain"), "lean-toolchain");
  const toolchain = checkToolchain("file" in pin ? textOf(pin.file) : null, hermetic, tree.root);
  const kit = readKit(paths.kit);
  const kitCheck = checkKit(kit);
  if (!toolchain.check.ok || !kitCheck.ok) {
    return stop([line(scan), ...(toolchain.check.ok ? [] : [line(toolchain.check)]), ...(kitCheck.ok ? [] : [line({ id: "kit", ok: false, detail: kitCheck.detail })])]);
  }
  const files = snapshotFiles(tree.snapshot, null);
  const have = new Set(read.listed.flatMap((file) => (file.leanModule === null ? [] : [file.leanModule])));
  const own = wanted.filter((module) => have.has(module));
  writeBuildTree(tree, component, own, files, read, kit);
  return build({ ...start, lines: [line(scan)], kit }, extras, [...own, ...extras.map((extra) => extra.module)]);
}

/** Replaces or adds generated modules in the tree and builds again. Lake recompiles only what changed. */
export function rebuildWith(scratch: Scratch, extras: readonly Extra[]): Scratch {
  const names = extras.map((extra) => extra.module);
  return build(scratch, extras, [...scratch.modules.filter((module) => !names.includes(module)), ...names]);
}

/** Whether the scratch tree compiled a module of the component. */
export function compiled(scratch: Scratch, module: string): boolean {
  return scratch.ok && scratch.modules.includes(module);
}

export type DriverRun = { readonly ok: boolean; readonly stdout: string; readonly problem: string | null };

/** Runs a kit-written driver with `lean --run` in the scratch tree, after the build. Its output stays in memory. */
export function runDriver(scratch: Scratch, name: string, text: string, args: readonly string[], timeoutMs = 10 * 60_000): DriverRun {
  writeFileSync(join(scratch.tree.component, `${name}.lean`), text);
  const hermetic = hermeticOf(scratch.tree, scratch.paths.elanHome);
  const result = runToolchain(hermetic, scratch.tree.component, ["lake", "env", "lean", "--run", `${name}.lean`, ...args], timeoutMs);
  const how = stoppedHow(result);
  if (how !== null) return { ok: false, stdout: "", problem: `the driver ${how}` };
  const out = outputOf(result);
  if (result.kind === "exited" && result.status === 0) return { ok: true, stdout: out.stdout, problem: null };
  return { ok: false, stdout: out.stdout, problem: scratch.scrub(`${out.stdout}\n${out.stderr}`).trim().split("\n").slice(0, 6).join(" | ") };
}

export function dropScratch(scratch: Scratch, keep: boolean): void {
  if (!keep) removeTree(scratch.tree);
}
