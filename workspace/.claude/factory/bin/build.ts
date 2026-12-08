// The developer's build: compiles a component's Lean files in a scratch tree and says whether
// they compile, with the first error by file, line and column.
// Usage: node .claude/factory/bin/build.ts <component> [--components-dir <dir>] [--keep]
//   --keep  keeps the scratch tree and prints its place on stderr
// Prints `ok <id> <detail>` or `FAIL <id> <detail>` for the scan and the build, then `BUILD ok`,
// `BUILD failed` or `BUILD not started: …`, then one line saying that this is not a verdict.
// Exit: 0 every module compiles; 1 the scan refuses a file, or a file does not compile;
//       2 usage, no such component, or the toolchain or the kit is not in order.
//
// It is never a verdict: no hash, no approval, no statement, no axiom and no second kernel is
// checked. It builds nothing inside components/, and compiles nothing the scan refuses.
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { isComponentName } from "../src/component/workspace.ts";
import { devBuild } from "../src/gate/dev-build.ts";
import { oneLine } from "../src/gate/detail.ts";
import { defaultPaths } from "../src/gate/run-gate.ts";
import type { ExitCode } from "../src/types.ts";

export const USAGE = "usage: build.ts <component> [--components-dir <dir>] [--keep]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

export type BuildArgs = { readonly component: string; readonly componentsDir: string | undefined; readonly keep: boolean };

/** The parsed arguments, or null on anything unexpected: an unknown option, an option given twice, a missing value, a second word. */
export function parseArgs(argv: readonly string[]): BuildArgs | null {
  const words: string[] = [];
  let componentsDir: string | undefined;
  let keep = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--keep") {
      if (keep) return null;
      keep = true;
    } else if (arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || value === "" || componentsDir !== undefined) return null;
      componentsDir = value;
      i += 1;
    } else if (arg.startsWith("-")) {
      return null;
    } else {
      words.push(arg);
    }
  }
  const component = words[0];
  return words.length === 1 && component !== undefined ? { component, componentsDir, keep } : null;
}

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
  if (!isComponentName(args.component)) return { code: 2, stdout: "", stderr: `build: not a component name: ${JSON.stringify(args.component)}\n` };
  const paths = defaultPaths(args.componentsDir);
  if (!isFolder(join(paths.components, args.component))) return { code: 2, stdout: "", stderr: `build: no such component: ${args.component}\n` };
  try {
    const built = devBuild(args.component, paths, args.keep);
    return { code: built.code, stdout: built.lines.map((line) => `${oneLine(line, 2000)}\n`).join(""), stderr: built.keptTree === null ? "" : `build: the scratch tree is kept at ${built.keptTree}\n` };
  } catch (error) {
    // One controlled line: a stack trace would carry absolute paths.
    return { code: 2, stdout: "", stderr: `build: the scratch tree could not be made (${error instanceof Error ? error.name : "unknown"})\n` };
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
