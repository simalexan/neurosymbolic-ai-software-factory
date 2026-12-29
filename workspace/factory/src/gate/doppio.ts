// Doppio, a checker of Lean export files whose exact bytes have a Lean proof by its authors.
//
// What is claimed: the program with the pinned SHA-256 answered this about this export file.
// Assumptions: their theorem holds for these bytes, and it runs on a real x86-64 processor and a
// real Linux. What is left out: it follows con-leche's rules, so it is no separate opinion on them.
// It accepts an empty file, so the caller must have read the export back first. This kit has not
// checked the theorem.
//
// Exit 0 with its line is the only yes. Every other ending is told apart, and none of them is a yes.
import { chmodSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Check } from "../types.ts";
import { runTool, type ToolResult } from "../util/run-tool.ts";
import { oneLine, type Scrub } from "./detail.ts";
import { outputOf, stoppedHow } from "./hermetic.ts";
import { readInput } from "./inputs.ts";
import { KIT_LABEL } from "./kit-files.ts";
import { DOPPIO_FILE, DOPPIO_SHA256, TIMEOUT_MS } from "./pins.ts";
import { writeInto, type Tree } from "./tree.ts";

export const DOPPIO_DID_NOT_RUN = "Doppio did not run: it needs x86-64 Linux, so this verdict says nothing about it";

const LABEL = `${KIT_LABEL}/${DOPPIO_FILE}`;
const COPY = "doppio";
const REASON_LIMIT = 300;

export function doppioRuns(platform: string, arch: string): boolean {
  return platform === "linux" && arch === "x64";
}

/** null for a yes, otherwise the problem in words. */
export function readDoppio(result: ToolResult, scrub: Scrub): string | null {
  const stopped = stoppedHow(result);
  if (stopped !== null || result.kind !== "exited") return `Doppio ${stopped}`;
  const { status } = result;
  const { stdout, stderr } = outputOf(result);
  if (status === 125) return `Doppio gave no verdict (exit 125): ${oneLine(scrub(`${stdout}\n${stderr}`), REASON_LIMIT)}`;
  if (status < 0 || status > 3) return `Doppio exited ${status}, which is none of its answers`;
  const last = stdout.replace(/\n+$/, "").split("\n").at(-1);
  if (last !== `verdict ${status}`) return `Doppio exited ${status} without the line "verdict ${status}"`;
  if (status === 1) return "Doppio rejected the export (exit 1)";
  if (status === 2) return "Doppio declined the export (exit 2: it uses something Doppio does not support), which is no rejection and no yes";
  if (status === 3) return "Doppio made no claim (exit 3: it ran out of room), which is no rejection and no yes";
  return null;
}

/**
 * Runs the program at `source` on the export, from a copy made of the very bytes that were hashed.
 * The copy is what runs: the kit's file has no execute permission and could change after the read.
 */
export function askDoppio(source: string, expectedSha256: string, tree: Tree, exportPath: string, scrub: Scrub): string | null {
  const notStarted = (why: string): string => `Doppio was not started: ${why}`;
  const read = readInput(source, LABEL);
  if ("problem" in read) return notStarted(read.problem);
  if (read.file.sha256 !== expectedSha256) return notStarted(`${LABEL} does not hash to the SHA-256 the gate pins`);
  const copy = join(tree.helper, COPY);
  try {
    writeInto(tree.helper, COPY, read.file.bytes);
    chmodSync(copy, 0o500);
  } catch (error) {
    return notStarted(`its copy could not be written (${(error as NodeJS.ErrnoException).code ?? "UNKNOWN"})`);
  }
  return readDoppio(runTool(copy, [resolve(exportPath)], { cwd: tree.root, env: {}, timeoutMs: TIMEOUT_MS.doppio }), scrub);
}

/** Adds Doppio's answer to the check line of the six kernels. A red line stays as it is, and Doppio is not asked. */
export function withDoppio(six: Check, platform: string, arch: string, ask: () => string | null): Check {
  if (!six.ok) return six;
  if (!doppioRuns(platform, arch)) return { ...six, detail: `${six.detail}; ${DOPPIO_DID_NOT_RUN}` };
  const problem = ask();
  if (problem !== null) return { ...six, ok: false, detail: `${problem}; before it, ${six.detail}` };
  return {
    ...six,
    detail: `${six.detail}; Doppio accepted the same export file (exit 0), run without a sandbox on a machine that reports x86-64 Linux; the program has the SHA-256 ${DOPPIO_SHA256}, the one its authors' Lean theorem names; that theorem assumes a real x86-64 processor and a real Linux, which an emulator would imitate and this gate does not check; it follows con-leche's rules, so it is no separate opinion on them`,
  };
}
