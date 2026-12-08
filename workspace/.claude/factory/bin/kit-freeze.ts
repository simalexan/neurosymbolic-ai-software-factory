// Freezes the kit's own Lean code: writes kit.sha256, the record the gate's `kit` check reads.
// It covers the Lean sources and lakefiles of lean/ and audit/ and the gate's Lean helper in
// src/gate/lean/. Run it after a deliberate change to one of those, and review the diff: a gate
// that vouches for a kit only means something while this record is under version control.
// Usage: node .claude/factory/bin/kit-freeze.ts [--check]
//   --check  writes nothing; exit 1 when kit.sha256 is missing or is not what would be written
// Exit: 0 written, or already current; 1 --check found a difference, or a kit file cannot be read; 2 usage.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { workspaceRoot } from "../src/component/workspace.ts";
import { currentKitRecord, KIT_RECORD } from "../src/gate/kit-files.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: kit-freeze.ts [--check]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

function existing(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** `kitRoot` is the kit folder; the command line always uses the workspace's own. */
export function freeze(kitRoot: string, checkOnly: boolean): Outcome {
  const current = currentKitRecord(kitRoot);
  if ("problems" in current) return { code: 1, stdout: current.problems.map((problem) => `FAIL kit ${problem}\n`).join(""), stderr: "" };
  const target = join(kitRoot, KIT_RECORD);
  const before = existing(target);
  if (before === current.text) return { code: 0, stdout: `ok kit ${KIT_RECORD} is current: ${current.files} files\n`, stderr: "" };
  if (checkOnly) return { code: 1, stdout: `FAIL kit ${KIT_RECORD} ${before === null ? "is missing" : "is not what the kit files hash to"}; to freeze the kit run: node .claude/factory/bin/kit-freeze.ts\n`, stderr: "" };
  try {
    writeFileSync(target, current.text);
  } catch {
    return { code: 1, stdout: `FAIL kit ${KIT_RECORD} cannot be written\n`, stderr: "" };
  }
  return { code: 0, stdout: `ok kit wrote ${KIT_RECORD}: ${current.files} files\n`, stderr: "" };
}

export function run(argv: readonly string[]): Outcome {
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== "--check")) return { code: 2, stdout: "", stderr: USAGE };
  return freeze(join(workspaceRoot(), ".claude", "factory"), argv[0] === "--check");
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
