// The gate: the one program whose answer counts (FACTORY.md, step 9 and step 11).
// Usage: node factory/bin/gate.ts <proof|evidence|connect> <component> [--paranoid] [--json <file>] [--components-dir <dir>] [--keep]
//   proof      Spec, Bridge, Impl, Proofs, Verdict, Wrong (and Table): every goal proven, every wrong version proven wrong
//   evidence   also Model and every Certs.* module: every answer of the search tool checked by Lean
//   connect    Spec, Bridge, Observed and ObservedProofs, nothing of Impl: every goal holds for production's
//              step as the harness observed it (connect/observed.json), checked by Lean. It runs no production code
//   --paranoid also re-checks an export with the independent kernels shipped with the toolchain and,
//              on x86-64 Linux, with Doppio
//   --json     writes the verdict (the Verdict of src/types.ts) to <file>
//   --keep     keeps the temporary tree and prints its place on stderr
// Prints one line per check, `ok <id> <detail>` or `FAIL <id> <detail>`, then `VERDICT green` or
// `VERDICT red`. Same files, same lines, same verdict file.
// The checks, in order: toolchain, kit, layout, manifest, frozen, approval, sentences, scan, table,
// observed (connect only), build, audit (followed by the auditor's own lines), kernel,
// kernel-independent, frozen-after, then goals and wrong-versions (proof), answers (evidence) or
// observed-goals (connect).
// Exit: 0 green; 1 red; 2 usage, no such component, or the gate could not run.
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isComponentName } from "../src/component/workspace.ts";
import { parseArgs, USAGE } from "../src/gate/args.ts";
import { oneLine } from "../src/gate/detail.ts";
import { defaultPaths, runGate } from "../src/gate/run-gate.ts";
import { verdictJson, verdictText } from "../src/gate/verdict.ts";
import type { ExitCode } from "../src/types.ts";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

function isFolder(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function run(argv: readonly string[]): Outcome {
  const args = parseArgs(argv);
  if (args === null) return { code: 2, stdout: "", stderr: USAGE };
  if (!isComponentName(args.component)) return { code: 2, stdout: "", stderr: `gate: not a component name: ${JSON.stringify(args.component)}\n` };
  const paths = defaultPaths(args.componentsDir);
  if (!isFolder(join(paths.components, args.component))) return { code: 2, stdout: "", stderr: `gate: no such component: ${args.component}\n` };

  let stderr = "";
  try {
    const { verdict, keptTree } = runGate({ gate: args.gate, component: args.component, paranoid: args.paranoid, keep: args.keep }, paths);
    const stdout = verdictText(verdict);
    if (keptTree !== null) stderr += `gate: the temporary tree is kept at ${keptTree}\n`;
    if (args.jsonFile !== undefined) {
      try {
        const target = resolve(args.jsonFile);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, verdictJson(verdict));
      } catch {
        // The lines above are true, but a caller that asked for the file must not read exit 0 or 1 as "the file is there".
        return { code: 2, stdout, stderr: `${stderr}gate: the verdict file could not be written: ${args.jsonFile}\n` };
      }
    }
    return { code: verdict.verdict === "green" ? 0 : 1, stdout, stderr };
  } catch (error) {
    // The only way here is a failure to make or write the temporary tree (or a defect in the gate).
    // No verdict is printed: a gate that could not run has not judged anything.
    const message = error instanceof Error ? error.message : String(error);
    return { code: 2, stdout: "", stderr: `${stderr}gate: could not run: ${oneLine(message, 400)}\n` };
  }
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
