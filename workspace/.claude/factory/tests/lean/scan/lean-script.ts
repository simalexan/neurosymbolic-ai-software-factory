// Runs one of the Lean probe scripts of this folder on the pinned toolchain, in a fresh folder
// outside the workspace, so nothing is built inside a shared tree.
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTool } from "../../../src/util/run-tool.ts";
import { LEAN_TOOLCHAIN } from "../../../src/scan/lean-tokens.ts";

const SCRIPTS = join(import.meta.dirname, "fixtures");

/** The script's standard output. Throws with what Lean said when the run did not end with status 0. */
export function runLeanScript(script: string, args: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "factory-scan-"));
  try {
    writeFileSync(join(dir, "lean-toolchain"), `${LEAN_TOOLCHAIN}\n`);
    copyFileSync(join(SCRIPTS, script), join(dir, script));
    // -M caps Lean's memory, in megabytes.
    const result = runTool("lean", ["-M", "4096", "--run", script, ...args], { cwd: dir, timeoutMs: 600_000 });
    if (result.kind !== "exited" || result.status !== 0) {
      const detail = result.kind === "exited" ? `status ${result.status}: ${result.stderr.slice(0, 2000)}` : result.kind;
      throw new Error(`lean --run ${script} did not finish: ${detail}`);
    }
    return result.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The folder that holds the toolchain's compiled modules (`lean --print-libdir`). */
export function leanLibDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "factory-scan-"));
  try {
    writeFileSync(join(dir, "lean-toolchain"), `${LEAN_TOOLCHAIN}\n`);
    const result = runTool("lean", ["--print-libdir"], { cwd: dir, timeoutMs: 120_000 });
    if (result.kind !== "exited" || result.status !== 0) throw new Error("lean --print-libdir did not finish");
    return result.stdout.trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The UTF-8 byte offset of every UTF-16 offset of `source`: Lean counts bytes, JavaScript counts UTF-16 units. */
export function byteOffsets(source: string): number[] {
  const bytes: number[] = [];
  let b = 0;
  for (let i = 0; i < source.length; ) {
    const point = source.codePointAt(i) ?? 0;
    const width = point > 0xffff ? 2 : 1;
    bytes[i] = b;
    if (width === 2) bytes[i + 1] = b;
    b += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
    i += width;
  }
  bytes[source.length] = b;
  return bytes;
}
