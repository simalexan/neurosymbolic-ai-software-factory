// The `kernel` check: `leanchecker` replays every declaration of each compiled component module
// through Lean's kernel, with the module's imports taken as given.
// It is Lean's own kernel, the one that compiled the files: it catches a declaration the kernel
// never saw (a build with the kernel check switched off), not a bug in that kernel.
//
// One process per module, on purpose. Given several modules, leanchecker 4.36.0 replays them in
// parallel tasks and crashed with SIGSEGV in 10 of 30 runs over the evidence fixture's modules,
// and in 10 of 10 with LEAN_NUM_THREADS=1; given one module it passed 54 of 54. A check that
// crashes at random cannot be part of "same files, same verdict".
// The crash was inside one process. Separate processes side by side did not show it: none of 800
// runs failed (50 rounds of the evidence gate's 16 modules, four at a time).
//
// The kit library's modules are not replayed here. Its root module `Factory` is a prefix of all
// the others, and leanchecker matches by prefix, so it cannot be asked for alone. The auditor's
// `replay` line re-checks every constant of the kit modules with the same kernel.
import { join } from "node:path";
import type { Check } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { count, oneLine, type Scrub } from "./detail.ts";
import { outputOf, runToolchainTogether, stoppedHow, type Hermetic } from "./hermetic.ts";
import { TIMEOUT_MS } from "./pins.ts";
import { compiledDir, type Tree } from "./tree.ts";

const REPLAYING = /^replaying (\S+)$/;
const MESSAGE_LIMIT = 400;
// Four: a round over 16 modules went from about 6.7 s one by one to about 3.2 s. One process peaks
// at 353 MB, so four stay far below the 8 GB of a small machine. The cheat suite runs several gates
// at once and counts four of these for each (JOBS in tests/lean/cheats/harness.ts).
const AT_ONCE = 4;

/**
 * The search path of the toolchain programs the gate points at compiled modules. The toolchain's
 * own folder comes first, so a file in a build folder can never stand in for a toolchain module.
 */
export function searchPathEnv(tree: Tree, sysroot: string): Record<string, string> {
  return { LEAN_SYSROOT: sysroot, LEAN_PATH: [join(sysroot, "lib", "lean"), compiledDir(tree.component), compiledDir(tree.library)].join(":") };
}

/** What leanchecker said about a rejected declaration: the text after "uncaught exception:". */
export function rejectionMessage(stderr: string): string {
  const marker = "uncaught exception: ";
  const at = stderr.indexOf(marker);
  return at < 0 ? "the kernel rejected a declaration" : stderr.slice(at + marker.length);
}

/** The modules a `leanchecker -v` run names as replayed, sorted. */
export function replayedModules(stdout: string): string[] {
  return stdout
    .split("\n")
    .flatMap((line) => {
      const match = REPLAYING.exec(line.trim());
      return match === null ? [] : [match[1] ?? ""];
    })
    .sort(compareCodeUnits);
}

/**
 * Replays the compiled component modules, one leanchecker process each, AT_ONCE at a time. All are
 * started; the results are read in sorted order and the first module that is not accepted is
 * reported. A killed process is red, with no retry. leanchecker is never started without a module
 * name: with none it replays the whole toolchain.
 */
export function runKernel(tree: Tree, hermetic: Hermetic, sysroot: string, modules: readonly string[], scrub: Scrub): Check {
  const fail = (detail: string): Check => ({ id: "kernel", ok: false, detail });
  if (modules.length === 0) return fail("no compiled module to replay");
  const env = searchPathEnv(tree, sysroot);
  const sorted = [...modules].sort(compareCodeUnits);
  const results = runToolchainTogether(hermetic, tree.root, sorted.map((module) => ["leanchecker", "-v", module]), TIMEOUT_MS.kernel, AT_ONCE, env);
  for (const [index, module] of sorted.entries()) {
    const result = results[index];
    if (result === undefined) return fail(`leanchecker on module ${module} gave no result`);
    const how = stoppedHow(result);
    if (how !== null) return fail(`leanchecker on module ${module} ${how}`);
    const { stdout, stderr } = outputOf(result);
    if (result.kind !== "exited" || result.status !== 0) return fail(`Lean's kernel rejected module ${module}: ${oneLine(scrub(rejectionMessage(stderr)), MESSAGE_LIMIT)}`);
    // leanchecker matches module names by prefix. Exactly the one module asked for must have been replayed.
    const replayed = replayedModules(stdout);
    if (replayed.length !== 1 || replayed[0] !== module) return fail(`leanchecker, asked for module ${module}, replayed: ${oneLine(replayed.join(", ") || "nothing", MESSAGE_LIMIT)}`);
  }
  return { id: "kernel", ok: true, detail: `leanchecker replayed every declaration of the ${count(modules.length, "component module")}, one process each; Lean's kernel accepted them all` };
}
