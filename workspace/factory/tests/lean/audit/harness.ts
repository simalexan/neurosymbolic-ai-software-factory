// Shared plumbing for the auditor's tests: a fresh temp tree per test file, the auditor built
// from the kit's sources inside it, each fixture compiled in its own folder with the hermetic
// recipe (scrubbed environment, empty HOME, no artifact cache, explicit toolchain), then audited.
// Nothing is built in place: Lake takes no lock, and two builds in one folder corrupt each other.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compareCodeUnits, listFiles } from "../../../src/util/paths.ts";
import { runTool } from "../../../src/util/run-tool.ts";
import type { ToolResult } from "../../../src/util/run-tool.ts";
import type { AuditRequest, Check } from "../../../src/types.ts";

export const TOOLCHAIN = "leanprover/lean4:v4.36.0";
export const FIXTURES = join(import.meta.dirname, "fixtures");
const AUDIT_SOURCES = join(import.meta.dirname, "..", "..", "..", "audit");
const LEAN_TIMEOUT_MS = 600_000;

// The request's types are the kit's shared ones (src/types.ts), so the gate and these tests read one definition.
export type { AuditDeclaredIn, AuditObligation, AuditRequest, TypeExpression } from "../../../src/types.ts";

export interface Workspace {
  /** The temp tree everything of one test file lives in. */
  readonly root: string;
  /** The toolchain folder, for LEAN_SYSROOT. */
  readonly sysroot: string;
  /** The copy of the auditor's sources, built. */
  readonly auditDir: string;
  /** The native auditor. */
  readonly auditor: string;
}

export interface AuditRun {
  /** The exit code, or null when the process did not exit by itself. */
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly checks: readonly Check[];
}

function elanHome(): string {
  return process.env["ELAN_HOME"] ?? join(homedir(), ".elan");
}

/** What a build may see: no inherited variable, an empty HOME, an empty cache that is never read. */
function hermeticEnv(root: string): Record<string, string> {
  return {
    HOME: join(root, "home"),
    ELAN_HOME: elanHome(),
    PATH: [join(elanHome(), "bin"), "/usr/bin", "/bin"].join(":"),
    LAKE_CACHE_DIR: join(root, "lake-cache"),
    LAKE_ARTIFACT_CACHE: "false",
    LAKE_NO_CACHE: "true",
    LC_ALL: "C",
    TZ: "UTC",
  };
}

function describeResult(result: ToolResult): string {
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

/** Runs a toolchain program through `elan run <toolchain>`, so no lean-toolchain file can pick another one. */
function runToolchain(root: string, cwd: string, args: readonly string[]): ToolResult {
  return runTool(join(elanHome(), "bin", "elan"), ["run", TOOLCHAIN, ...args], {
    cwd,
    timeoutMs: LEAN_TIMEOUT_MS,
    env: hermeticEnv(root),
  });
}

function lakeBuild(root: string, cwd: string, target: string): void {
  const result = runToolchain(root, cwd, ["lake", "build", target, "--wfail", "--keep-toolchain", "--no-ansi"]);
  if (result.kind !== "exited" || result.status !== 0) {
    throw new Error(`lake build ${target} failed in ${cwd}: ${describeResult(result)}`);
  }
}

/** A fresh temp tree with the auditor built from the kit's sources (and only its sources). */
export function openWorkspace(): Workspace {
  const root = mkdtempSync(join(tmpdir(), "factory-audit-"));
  mkdirSync(join(root, "home"));
  mkdirSync(join(root, "lake-cache"));
  const auditDir = join(root, "audit");
  const sources = listFiles(AUDIT_SOURCES, "", (p) => p === "lakefile.toml" || p.endsWith(".lean"));
  for (const file of sources) {
    mkdirSync(dirname(join(auditDir, file)), { recursive: true });
    cpSync(join(AUDIT_SOURCES, file), join(auditDir, file));
  }
  writeFileSync(join(auditDir, "lean-toolchain"), `${TOOLCHAIN}\n`);
  lakeBuild(root, auditDir, "auditor");
  const prefix = runToolchain(root, auditDir, ["lean", "--print-prefix"]);
  if (prefix.kind !== "exited" || prefix.status !== 0) {
    throw new Error(`lean --print-prefix failed: ${describeResult(prefix)}`);
  }
  return { root, sysroot: prefix.stdout.trim(), auditDir, auditor: join(auditDir, ".lake", "build", "bin", "auditor") };
}

export function closeWorkspace(ws: Workspace): void {
  rmSync(ws.root, { recursive: true, force: true });
}

/** `Certs/Q1_all.lean` is module `Certs.Q1_all`. */
function moduleOfFile(file: string): string {
  return file.slice(0, -".lean".length).split("/").join(".");
}

/**
 * Compiles one fixture in its own folder `<root>/<folder>`. `layers` are fixture folders copied in
 * order, a later one replacing files of an earlier one; the lakefile is generated here from the
 * files that ended up in the folder. Returns the folder.
 */
export function buildFixture(ws: Workspace, folder: string, layers: readonly string[]): string {
  const dir = join(ws.root, folder);
  mkdirSync(dir);
  for (const layer of layers) {
    for (const file of listFiles(join(FIXTURES, layer), "", (p) => p.endsWith(".lean"))) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(join(FIXTURES, layer, file), join(dir, file));
    }
  }
  const roots = listFiles(dir, "", (p) => p.endsWith(".lean")).map(moduleOfFile).sort(compareCodeUnits);
  const lakefile = [
    'name = "fixture"',
    'defaultTargets = ["Fixture"]',
    "",
    "[[lean_lib]]",
    'name = "Fixture"',
    `roots = [${roots.map((r) => JSON.stringify(r)).join(", ")}]`,
    "",
  ].join("\n");
  writeFileSync(join(dir, "lakefile.toml"), lakefile);
  writeFileSync(join(dir, "lean-toolchain"), `${TOOLCHAIN}\n`);
  lakeBuild(ws.root, dir, "Fixture");
  return dir;
}

/** Where Lake puts the compiled modules of a fixture. */
export function compiledDir(fixtureDir: string): string {
  return join(fixtureDir, ".lake", "build", "lib", "lean");
}

function parseChecks(stdout: string): Check[] {
  const checks: Check[] = [];
  for (const line of stdout.split("\n")) {
    if (line === "") continue;
    const value: unknown = JSON.parse(line);
    if (typeof value !== "object" || value === null) throw new Error(`not an object: ${line}`);
    const record = value as Record<string, unknown>;
    const { id, ok, detail } = record;
    // The brief fixes these three keys, in this order, and no other.
    if (Object.keys(record).join(",") !== "id,ok,detail" || typeof id !== "string" || typeof ok !== "boolean" || typeof detail !== "string") {
      throw new Error(`not a check line: ${line}`);
    }
    checks.push({ id, ok, detail });
  }
  return checks;
}

function finish(result: ToolResult, parse: boolean): AuditRun {
  if (result.kind === "spawn-error") throw new Error(`the auditor did not start: ${result.code}`);
  const status = result.kind === "exited" ? result.status : null;
  return { status, stdout: result.stdout, stderr: result.stderr, checks: parse ? parseChecks(result.stdout) : [] };
}

/** What the auditor itself may see: where the toolchain is and where the compiled modules are. */
function auditorEnv(ws: Workspace, leanPath: readonly string[]): Record<string, string> {
  return { LEAN_SYSROOT: ws.sysroot, LEAN_PATH: leanPath.join(":"), PATH: "/usr/bin:/bin", LC_ALL: "C", TZ: "UTC" };
}

/** Runs the native auditor with raw arguments, from `cwd`, with `leanPath` as the only search path. */
export function runAuditor(ws: Workspace, cwd: string, args: readonly string[], leanPath: readonly string[], parse = true): AuditRun {
  return finish(runTool(ws.auditor, args, { cwd, timeoutMs: LEAN_TIMEOUT_MS, env: auditorEnv(ws, leanPath) }), parse);
}

/** Runs the native auditor in an environment given whole, to see what it does when a variable is missing or wrong. */
export function runAuditorIn(ws: Workspace, cwd: string, args: readonly string[], env: Readonly<Record<string, string>>): AuditRun {
  return finish(runTool(ws.auditor, args, { cwd, timeoutMs: LEAN_TIMEOUT_MS, env }), true);
}

/** Writes the request (an object, or raw text for a malformed one) and returns its file name. */
export function writeRequest(dir: string, request: AuditRequest | string, name = "request.json"): string {
  writeFileSync(join(dir, name), typeof request === "string" ? request : `${JSON.stringify(request, null, 2)}\n`);
  return name;
}

/** The usual run: native auditor over a built fixture. */
export function audit(ws: Workspace, fixtureDir: string, request: AuditRequest | string): AuditRun {
  return runAuditor(ws, fixtureDir, [writeRequest(fixtureDir, request)], [compiledDir(fixtureDir)]);
}

/** The same audit through the interpreter: `lean --run Main.lean`, with the auditor's own modules on the path. */
export function auditInterpreted(ws: Workspace, fixtureDir: string, request: AuditRequest): AuditRun {
  const name = writeRequest(fixtureDir, request);
  const leanPath = [compiledDir(ws.auditDir), compiledDir(fixtureDir)];
  return finish(
    runTool(join(ws.sysroot, "bin", "lean"), ["--run", join(ws.auditDir, "Main.lean"), name], {
      cwd: fixtureDir,
      timeoutMs: LEAN_TIMEOUT_MS,
      env: auditorEnv(ws, leanPath),
    }),
    true,
  );
}

/** The same audit with the search path set by `lake env`, run from the fixture's folder. */
export function auditUnderLakeEnv(ws: Workspace, fixtureDir: string, request: AuditRequest): AuditRun {
  const name = writeRequest(fixtureDir, request);
  return finish(runToolchain(ws.root, fixtureDir, ["lake", "env", ws.auditor, name]), true);
}

/** The request of a fixture folder, as written beside its sources. */
export function requestOf(fixture: string): AuditRequest {
  return JSON.parse(readFileSync(join(FIXTURES, fixture, "request.json"), "utf8")) as AuditRequest;
}

/** The ids of the failing lines, sorted, for exact comparison. */
export function failing(run: AuditRun): string[] {
  return run.checks.filter((c) => !c.ok).map((c) => c.id).sort(compareCodeUnits);
}

export function check(run: AuditRun, id: string): Check {
  const found = run.checks.find((c) => c.id === id);
  if (found === undefined) throw new Error(`no line with id ${id} in:\n${run.stdout}`);
  return found;
}

/**
 * The ids the auditor prints for a request, in order. They depend on the request alone, except
 * that an optional obligation whose theorem is absent prints `obligation-absent:<id>`.
 */
export function lineIds(request: AuditRequest, absent: readonly string[] = []): string[] {
  return [
    "request",
    "load",
    ...request.obligations.map((o) => (absent.includes(o.id) ? `obligation-absent:${o.id}` : `obligation:${o.id}`)),
    ...(request.specConstants ?? []).map((c) => `spec:${c}`),
    ...(request.declaredIn ?? []).map((d) => `declared:${d.constant}`),
    ...(request.conjunction ? ["conjunction"] : []),
    ...(request.docs ?? []).map((c) => `doc:${c}`),
    "imports",
    "closed-world",
    "replay",
    "flags",
    "tables",
  ];
}
