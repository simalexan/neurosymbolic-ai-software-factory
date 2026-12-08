// The developer's build: does the component compile? One answer, with the first error by file,
// line and column, from a scratch tree that is thrown away.
//
// IT IS NOT A VERDICT. It checks no hash, no approval, no statement and no axiom, and it runs
// neither the auditor nor a second kernel. A build that passes here says only that Lean compiled
// the files. Only the gate says more, and every answer of this tool ends by saying so.
//
// What it shares with the gate, on purpose: it compiles nothing the scan refuses (the scan is the
// one layer that keeps code from running while a file compiles, and a writer agent may start this
// build without being asked); it builds from the bytes it read, in an empty tree, with the
// generated lakefile and the pinned toolchain, never inside components/; and it reports a failed
// build the way the gate does.
import { join } from "node:path";
import { everyGateModule } from "../component/modules.ts";
import { kitLibraryModules, runBuild, writeBuildTree } from "./build.ts";
import { readComponent } from "./component-inputs.ts";
import { firstOf, scrubber } from "./detail.ts";
import { readInput, textOf } from "./inputs.ts";
import { checkKit, readKit } from "./kit-files.ts";
import type { GatePaths } from "./run-gate.ts";
import { scanCheck, snapshotFiles } from "./text-checks.ts";
import { checkToolchain } from "./toolchain.ts";
import { createTree, hermeticOf, removeTree } from "./tree.ts";
import type { Check, ExitCode } from "../types.ts";

export const NOT_A_VERDICT = "This is not a verdict: it checks no hash, no statement and no axiom. Run the gate for one.";

export type DevBuild = {
  /** 0 every module compiles; 1 the scan refuses a file or a file does not compile; 2 the build could not be started. */
  readonly code: ExitCode;
  /** What to print, one line each: `ok <id> <detail>`, `FAIL <id> <detail>`, `note <text>`, then the `BUILD` line. */
  readonly lines: readonly string[];
  readonly keptTree: string | null;
};

function line(check: Check): string {
  return `${check.ok ? "ok" : "FAIL"} ${check.id} ${check.detail}`;
}

/** Builds the component's Lean files (every module present, as the evidence gate would) in a fresh tree. Throws only when the tree cannot be made. */
export function devBuild(component: string, paths: GatePaths, keep = false): DevBuild {
  const tree = createTree(paths.transient, component);
  const lines: string[] = [];
  const done = (code: ExitCode, last: string): DevBuild => ({ code, lines: [...lines, last, NOT_A_VERDICT], keptTree: keep ? tree.root : null });
  try {
    const scrub = scrubber([{ path: tree.root, word: "<tree>" }, { path: paths.elanHome, word: "<elan>" }]);
    const read = readComponent(join(paths.components, component), component, "evidence", tree.snapshot);
    // What the folder may not hold is not copied, so it is not compiled either. Say so: a module that imports it will not be found.
    for (const problem of read.walkProblems) lines.push(`note not compiled: ${problem}`);
    if (read.readProblems.length > 0) {
      lines.push(line({ id: "read", ok: false, detail: firstOf([...read.readProblems]) }));
      return done(1, "BUILD failed: a file of the component could not be read");
    }

    const scan = scanCheck(read);
    lines.push(line(scan));
    if (!scan.ok) return done(1, "BUILD not started: the scan refuses a file, and nothing it refuses is compiled");

    const files = snapshotFiles(tree.snapshot, null);
    // Every module some gate compiles: the evidence gate's, and the connect gate's observed step.
    const modules = everyGateModule(files);
    if (modules.length === 0) {
      lines.push(line({ id: "build", ok: false, detail: "the component folder holds no Lean module to compile" }));
      return done(1, "BUILD failed");
    }

    const hermetic = hermeticOf(tree, paths.elanHome);
    const pin = readInput(join(paths.workspace, "lean-toolchain"), "lean-toolchain");
    const toolchain = checkToolchain("file" in pin ? textOf(pin.file) : null, hermetic, tree.root);
    const kit = readKit(paths.kit);
    const kitCheck = checkKit(kit);
    if (!toolchain.check.ok || !kitCheck.ok) {
      if (!toolchain.check.ok) lines.push(line(toolchain.check));
      if (!kitCheck.ok) lines.push(line({ id: "kit", ok: false, detail: kitCheck.detail }));
      return done(2, "BUILD not started: the toolchain or the kit is not in order");
    }

    writeBuildTree(tree, component, modules, files, read, kit);
    const build = runBuild(tree, hermetic, scrub, modules, kitLibraryModules(kit));
    lines.push(line(build.check));
    return build.check.ok ? done(0, "BUILD ok") : done(1, "BUILD failed");
  } finally {
    if (!keep) removeTree(tree);
  }
}
