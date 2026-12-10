// The `toolchain` check: the workspace pins exactly one Lean, and that Lean is the one that answers.
// It compares version strings. It does not show that the binaries under ELAN_HOME are the official
// ones: a modified toolchain that prints the right strings passes. The toolchain is trusted.
import { statSync } from "node:fs";
import { join } from "node:path";
import type { Check } from "../types.ts";
import { firstOf, oneLine } from "./detail.ts";
import { outputOf, runToolchain, stoppedHow, type Hermetic } from "./hermetic.ts";
import { LAKE_VERSION_LINE, LEAN_COMMIT, LEAN_VERSION, LEAN_VERSION_PREFIX, TIMEOUT_MS, TOOLCHAIN, TOOLCHAIN_FILE_TEXT } from "./pins.ts";

export type ToolchainFacts = {
  /** The bytes of the workspace's lean-toolchain as text, or null when the file could not be read. */
  readonly fileText: string | null;
  /** What `lean --version` and `lake --version` printed, or null when the program did not exit 0. */
  readonly leanVersion: string | null;
  readonly lakeVersion: string | null;
};

/** What is wrong with the workspace's lean-toolchain file, if anything. Pure. */
export function pinFileProblems(fileText: string | null): string[] {
  if (fileText === null) return ["lean-toolchain cannot be read"];
  return fileText === TOOLCHAIN_FILE_TEXT ? [] : [`lean-toolchain is not exactly "${TOOLCHAIN}" and a newline`];
}

/** Every way the facts differ from the pins. Pure. */
export function toolchainProblems(facts: ToolchainFacts): string[] {
  const problems = pinFileProblems(facts.fileText);
  if (facts.leanVersion === null) problems.push(`lean of ${TOOLCHAIN} did not answer --version`);
  else if (!facts.leanVersion.startsWith(LEAN_VERSION_PREFIX)) problems.push(`lean --version does not start with "${LEAN_VERSION_PREFIX}"`);
  else if (!facts.leanVersion.includes(`commit ${LEAN_COMMIT}`)) problems.push(`lean --version does not name commit ${LEAN_COMMIT}`);
  if (facts.lakeVersion === null) problems.push(`lake of ${TOOLCHAIN} did not answer --version`);
  else if (facts.lakeVersion !== LAKE_VERSION_LINE) problems.push(`lake --version is not "${LAKE_VERSION_LINE}"`);
  return problems;
}

/** The Lean version a `lean --version` line names, or "unknown". */
export function leanVersionOf(versionLine: string | null): string {
  const match = versionLine === null ? null : /^Lean \(version ([0-9A-Za-z.+-]+),/.exec(versionLine);
  return match?.[1] ?? "unknown";
}

export type ToolchainResult = {
  readonly check: Check;
  /** The toolchain's folder (LEAN_SYSROOT), when the check passed. */
  readonly sysroot: string | null;
  /** For the verdict's `lean` field. */
  readonly lean: string;
};

function ask(hermetic: Hermetic, cwd: string, args: readonly string[]): { answer: string | null; trouble: string | null } {
  const result = runToolchain(hermetic, cwd, args, TIMEOUT_MS.probe);
  const how = stoppedHow(result);
  if (how !== null) return { answer: null, trouble: `${args.join(" ")} ${how}` };
  if (result.kind === "exited" && result.status === 0) return { answer: outputOf(result).stdout.trim(), trouble: null };
  return { answer: null, trouble: null };
}

function isToolchainFolder(path: string): boolean {
  try {
    return path.startsWith("/") && statSync(join(path, "lib", "lean", "Init.olean")).isFile();
  } catch {
    return false;
  }
}

/** Where elan keeps a toolchain: `leanprover/lean4:v4.36.0` is the folder `leanprover--lean4---v4.36.0`. */
export function toolchainFolder(elanHome: string): string {
  return join(elanHome, "toolchains", TOOLCHAIN.replace("/", "--").replace(":", "---"));
}

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function checkToolchain(fileText: string | null, hermetic: Hermetic, cwd: string): ToolchainResult {
  // `elan run` starts a download when the toolchain is missing. The gate installs nothing, so it does not ask.
  if (!isFolder(toolchainFolder(hermetic.elanHome))) {
    const problems = [...pinFileProblems(fileText), `${TOOLCHAIN} is not installed under ELAN_HOME, and the gate installs nothing`];
    return { check: { id: "toolchain", ok: false, detail: firstOf(problems) }, sysroot: null, lean: "unknown" };
  }
  const lean = ask(hermetic, cwd, ["lean", "--version"]);
  const lake = ask(hermetic, cwd, ["lake", "--version"]);
  const problems = toolchainProblems({ fileText, leanVersion: lean.answer, lakeVersion: lake.answer });
  for (const trouble of [lean.trouble, lake.trouble]) {
    if (trouble !== null) problems.push(oneLine(trouble, 200));
  }
  let sysroot: string | null = null;
  if (problems.length === 0) {
    const prefix = ask(hermetic, cwd, ["lean", "--print-prefix"]);
    if (prefix.answer !== null && isToolchainFolder(prefix.answer)) sysroot = prefix.answer;
    else problems.push("lean --print-prefix does not name a folder that holds lib/lean/Init.olean");
  }
  const check: Check =
    problems.length === 0
      ? { id: "toolchain", ok: true, detail: `Lean ${LEAN_VERSION}, commit ${LEAN_COMMIT}; ${LAKE_VERSION_LINE}; lean-toolchain is ${TOOLCHAIN}` }
      : { id: "toolchain", ok: false, detail: firstOf(problems) };
  return { check, sysroot, lean: leanVersionOf(lean.answer) };
}
