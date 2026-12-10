// A fresh build tree for the evidence tests, and the scrubbed way every Lean run in it starts.
// Lake reuses compiled files it finds and a per-toolchain cache, so nothing is built in place:
// the tree holds a copy of the kit's library sources, the files a test writes and a lakefile
// written here. The recipe is the one the scouts verified; it is not the gate, which has its own.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { listFiles } from "../../../src/util/paths.ts";
import { runTool, type ToolResult } from "../../../src/util/run-tool.ts";

export const TOOLCHAIN = "leanprover/lean4:v4.36.0";
const LIBRARY_DIR = join(import.meta.dirname, "..", "..", "..", "lean");
/** Lean stops a check that grows past this many megabytes, so a bad certificate fails instead of taking the machine down. */
const MEMORY_CAP_MB = 4096;

export type BuildTree = {
  readonly root: string;
  /** The package under test: Model.lean, Certs/ and whatever else a test writes. */
  readonly work: string;
  readonly env: Readonly<Record<string, string>>;
};

function elanHome(): string {
  const fromEnv = process.env["ELAN_HOME"];
  return fromEnv !== undefined && fromEnv !== "" ? fromEnv : join(homedir(), ".elan");
}

const WORK_LAKEFILE = [
  'name = "work"',
  'defaultTargets = ["Work"]',
  "",
  "[[require]]",
  'name = "factory"',
  'path = "../kit/lean"',
  "",
  "[[lean_lib]]",
  'name = "Work"',
  'globs = ["Model", "Answers", "Certs.+"]',
  `weakLeanArgs = ["-M", "${MEMORY_CAP_MB}"]`,
  "",
].join("\n");

export function createBuildTree(): BuildTree {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-evidence-")));
  const src = join(root, "src");
  const kit = join(src, "kit", "lean");
  const work = join(src, "work");
  for (const dir of [kit, work, join(root, "home"), join(root, "lake-cache")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(src, "lean-toolchain"), `${TOOLCHAIN}\n`);
  for (const rel of listFiles(LIBRARY_DIR, "", (path) => path === "lakefile.toml" || path.endsWith(".lean"))) {
    mkdirSync(dirname(join(kit, rel)), { recursive: true });
    cpSync(join(LIBRARY_DIR, rel), join(kit, rel));
  }
  writeFileSync(join(work, "lakefile.toml"), WORK_LAKEFILE);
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

/** Writes one source file of the package under test, for example "Certs/Q1_all.lean". */
export function writeSource(tree: BuildTree, relPath: string, text: string): void {
  const target = join(tree.work, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

/** `lake build +A +B ...` for the named modules. A warning fails the build. */
export function buildModules(tree: BuildTree, modules: readonly string[], timeoutMs: number = 420_000): ToolResult {
  const args = ["run", TOOLCHAIN, "lake", "build", ...modules.map((module) => `+${module}`), "--wfail", "--keep-toolchain", "--no-ansi"];
  return runTool(join(elanHome(), "bin", "elan"), args, { cwd: tree.work, timeoutMs, env: tree.env });
}

export type LeanError = { readonly file: string; readonly line: number; readonly message: string };

/** The `error: <file>:<line>:<column>: <message>` lines Lean printed, each with the lines that continue it. */
export function leanErrors(result: ToolResult): LeanError[] {
  const lines = (result.kind === "spawn-error" ? "" : result.stdout).split("\n");
  const errors: LeanError[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^error: ([^:]+\.lean):(\d+):\d+: (.*)$/.exec(lines[i] ?? "");
    if (match === null) continue;
    const message = [match[3] ?? ""];
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j] ?? "";
      if (/^(error|warning|info|trace): /.test(next) || /^[✔✖⚠ℹ] \[/.test(next) || next.startsWith("Some required targets")) break;
      message.push(next);
    }
    errors.push({ file: match[1] ?? "", line: Number(match[2]), message: message.join("\n") });
  }
  return errors;
}

export function exitStatus(result: ToolResult): number | string {
  return result.kind === "exited" ? result.status : result.kind;
}

/** What a run printed, for an assertion message. */
export function describeRun(result: ToolResult): string {
  return result.kind === "spawn-error" ? `spawn error ${result.code}` : `${result.kind}${result.kind === "exited" ? ` ${result.status}` : ""}\n${result.stdout}\n${result.stderr}`;
}
