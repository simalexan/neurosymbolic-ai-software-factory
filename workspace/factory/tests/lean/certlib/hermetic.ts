// A fresh build tree for one test file, and the scrubbed environment every Lean run in it uses.
// Lake reuses planted .olean files and a per-toolchain artifact cache, so nothing is built in place:
// the tree holds only the library sources, the fixture sources and a lakefile written here.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { listFiles } from "../../../src/util/paths.ts";
import { runTool } from "../../../src/util/run-tool.ts";
import type { ToolResult } from "../../../src/util/run-tool.ts";

export const TOOLCHAIN = "leanprover/lean4:v4.36.0";

const HERE = import.meta.dirname;
export const LIBRARY_DIR = join(HERE, "..", "..", "..", "lean");
export const FIXTURES_DIR = join(HERE, "fixtures");

/** Lean stops a kernel check that grows past this, so a bad certificate fails instead of taking the machine down. */
const MEMORY_CAP_MB = 4096;

export interface BuildTree {
  readonly root: string;
  /** The package the tests build in: it requires the library by path. */
  readonly work: string;
  readonly env: Readonly<Record<string, string>>;
}

function elanHome(): string {
  const fromEnv = process.env["ELAN_HOME"];
  return fromEnv !== undefined && fromEnv !== "" ? fromEnv : join(homedir(), ".elan");
}

function isLibrarySource(relPath: string): boolean {
  return relPath === "lakefile.toml" || relPath.endsWith(".lean");
}

/** The lakefile of the test package. `modules` are Lake globs; every module a test builds must match one. */
export function workLakefile(modules: readonly string[]): string {
  return [
    'name = "work"',
    'defaultTargets = ["Work"]',
    "",
    "[[require]]",
    'name = "factory"',
    'path = "../kit/lean"',
    "",
    "[[lean_lib]]",
    'name = "Work"',
    `globs = [${modules.map((m) => JSON.stringify(m)).join(", ")}]`,
    `weakLeanArgs = ["-M", "${MEMORY_CAP_MB}"]`,
    "",
  ].join("\n");
}

export function createBuildTree(modules: readonly string[]): BuildTree {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-certlib-")));
  const src = join(root, "src");
  const kit = join(src, "kit", "lean");
  const work = join(src, "work");
  for (const dir of [kit, work, join(root, "home"), join(root, "lake-cache")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(src, "lean-toolchain"), `${TOOLCHAIN}\n`);
  for (const rel of listFiles(LIBRARY_DIR, "", isLibrarySource)) {
    mkdirSync(dirname(join(kit, rel)), { recursive: true });
    cpSync(join(LIBRARY_DIR, rel), join(kit, rel));
  }
  writeFileSync(join(work, "lakefile.toml"), workLakefile(modules));
  const elan = elanHome();
  return {
    root,
    work,
    env: {
      HOME: join(root, "home"),
      ELAN_HOME: elan,
      PATH: [join(elan, "bin"), "/usr/bin", "/bin"].join(":"),
      LAKE_CACHE_DIR: join(root, "lake-cache"),
      LAKE_ARTIFACT_CACHE: "false",
      LAKE_NO_CACHE: "true",
      LC_ALL: "C",
      TZ: "UTC",
    },
  };
}

export function removeBuildTree(tree: BuildTree): void {
  rmSync(tree.root, { recursive: true, force: true });
}

/** Writes one source file of the test package, for example "Certs/Q1_all.lean". */
export function writeSource(tree: BuildTree, relPath: string, text: string): void {
  const target = join(tree.work, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

export function copyFixtures(tree: BuildTree, keep: (relPath: string) => boolean = () => true): void {
  for (const rel of listFiles(FIXTURES_DIR, "", (p) => p.endsWith(".lean") && keep(p))) {
    mkdirSync(dirname(join(tree.work, rel)), { recursive: true });
    cpSync(join(FIXTURES_DIR, rel), join(tree.work, rel));
  }
}

function elanRun(tree: BuildTree, args: readonly string[], timeoutMs: number): ToolResult {
  return runTool(join(elanHome(), "bin", "elan"), ["run", TOOLCHAIN, ...args], {
    cwd: tree.work,
    timeoutMs,
    env: tree.env,
  });
}

/** `lake build +A +B ...` for the named modules. A warning fails the build. */
export function buildModules(tree: BuildTree, modules: readonly string[], timeoutMs = 300_000): ToolResult {
  return elanRun(tree, ["lake", "build", ...modules.map((m) => `+${m}`), "--wfail", "--keep-toolchain", "--no-ansi"], timeoutMs);
}

/** Runs a Lean program of the test package with the built modules on its search path. */
export function runLeanProgram(tree: BuildTree, file: string, args: readonly string[], timeoutMs = 300_000): ToolResult {
  return elanRun(tree, ["lake", "env", "lean", "--run", file, ...args], timeoutMs);
}

export interface LeanError {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/** The `error: <file>:<line>:<col>: <message>` lines Lean printed, with the lines that continue each message. */
export function leanErrors(output: string): LeanError[] {
  const errors: LeanError[] = [];
  const lines = output.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^error: ([^:]+\.lean):(\d+):(\d+): (.*)$/.exec(lines[i] ?? "");
    if (match === null) continue;
    const message = [match[4] ?? ""];
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j] ?? "";
      if (/^(error|warning|info|trace): /.test(next) || /^[✔✖⚠ℹ] \[/.test(next) || next.startsWith("Some required targets")) break;
      message.push(next);
    }
    errors.push({ file: match[1] ?? "", line: Number(match[2]), column: Number(match[3]), message: message.join("\n") });
  }
  return errors;
}

/** What a tool run printed, for an assertion message. */
export function describeRun(result: ToolResult): string {
  switch (result.kind) {
    case "exited":
      return `exit ${result.status}\n${result.stdout}\n${result.stderr}`;
    case "timeout":
      return `timeout\n${result.stdout}\n${result.stderr}`;
    case "signal":
      return `signal ${result.signal}\n${result.stdout}\n${result.stderr}`;
    case "spawn-error":
      return `spawn error ${result.code}`;
  }
}

export function exitStatus(result: ToolResult): number | null {
  return result.kind === "exited" ? result.status : null;
}

export function stdoutOf(result: ToolResult): string {
  return result.kind === "spawn-error" ? "" : result.stdout;
}
