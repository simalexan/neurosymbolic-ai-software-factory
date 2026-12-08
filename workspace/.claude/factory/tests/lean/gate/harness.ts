// Shared plumbing for the gate's tests that run Lean.
// A test component is put together in a fresh temp folder from fixture layers (a later layer
// replaces files of an earlier one), given its generated lakefile.toml, and then frozen by the
// kit's own tools, in the kit's own order: read-back.ts bundle, one recorded reading per goal,
// freeze.ts. So frozen.sha256, approval.json and readback.json are the tools' bytes, not a
// test's imitation of them. Then the folder is handed to the gate through its command line code.
// Nothing is built in the workspace: the gate makes its own tree under a transient folder that
// lives inside the test's temp folder.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { run as runFreezeBin } from "../../../bin/freeze.ts";
import { run } from "../../../bin/gate.ts";
import { run as runReadBackBin } from "../../../bin/read-back.ts";
import { run as runRowsBin } from "../../../bin/rows.ts";
import { listComponentFiles } from "../../../src/component/files.ts";
import { writeLakefile } from "../../../src/component/lakefile.ts";
import { readManifest } from "../../../src/component/manifest.ts";
import { checkedGoals } from "../../../src/rows/check-text.ts";
import { parseVerdict } from "../../../src/report/verdict-file.ts";
import type { Check, GateName, Verdict } from "../../../src/types.ts";
import { listFiles } from "../../../src/util/paths.ts";
import { runTool } from "../../../src/util/run-tool.ts";

export const FIXTURES = join(import.meta.dirname, "fixtures");
export const KIT = join(import.meta.dirname, "..", "..", "..");
export const GATE_BIN = join(KIT, "bin", "gate.ts");
/** Every fixture is the component `bell`: its factory.json says so, and the manifest reader compares. */
export const COMPONENT = "bell";

export type Assembly = {
  /** The temp folder everything of one test lives in. */
  readonly root: string;
  readonly componentsDir: string;
  /** <componentsDir>/bell */
  readonly dir: string;
  /** FACTORY_TRANSIENT_DIR for the gate. */
  readonly transient: string;
  readonly verdictFile: string;
};

export type AssembleOptions = {
  /** Runs after the layers are copied and before lakefile.toml and frozen.sha256 are written. */
  readonly beforeFreeze?: (dir: string) => void;
  /** Runs last: what a writer does to a frozen component. */
  readonly afterFreeze?: (dir: string) => void;
};

export function copyLayer(layer: string, dir: string): void {
  const source = join(FIXTURES, layer);
  for (const file of listFiles(source, "")) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(join(source, file), join(dir, file));
  }
}

/** Who the fixtures are approved by. Nobody is: the name says so wherever it is printed. */
export const APPROVED_BY = "the gate's tests, no person approved it";
/** Who approved each goal without rows: the tests, as a draft. */
export const ROWS_BY = "the gate's tests";

/**
 * Gives every row of the component the answer Lean gives it, the way an agent rehearsing a draft
 * would: each row answered `allowed` as a draft, then, for every row Lean forbids, the Lean kept
 * (keep-lean, as a draft). Lean decides; nothing here does. Goals without a check in Check.lean
 * are approved without rows, as a draft. Throws unless `rows.ts check` ends clear.
 */
export function answerRowsAsLeanDoes(componentsDir: string, component: string, env: Readonly<Record<string, string>>): void {
  const dir = join(componentsDir, component);
  const manifest = readManifest(dir);
  if (!manifest.ok) throw new Error(`manifest: ${manifest.problems.join("; ")}`);
  const rows = (...args: string[]): { code: number; stdout: string; stderr: string } => withEnv(env, () => runRowsBin([...args, "--components-dir", componentsDir]));
  const must = (what: string, outcome: { code: number; stdout: string; stderr: string }): string => {
    if (outcome.code !== 0) throw new Error(`${what} refused the fixture: ${outcome.stdout}${outcome.stderr}`);
    return outcome.stdout;
  };
  const checked = checkedGoals(dir);
  for (const goal of manifest.value.goals.filter((entry) => !checked.includes(entry.id))) {
    must(`rows.ts resolve --goal ${goal.id}`, rows("resolve", component, "--goal", String(goal.id), "--choice", "without-rows", "--by", ROWS_BY, "--draft"));
  }
  if (checked.length === 0) return;
  must("rows.ts generate", rows("generate", component));
  const ask = must("rows.ts ask", rows("ask", component));
  for (const match of ask.matchAll(/^ask row ([0-9]+):/gm)) must(`rows.ts answer --row ${match[1] ?? ""}`, rows("answer", component, "--row", match[1] ?? "", "--says", "allowed", "--by", ROWS_BY, "--draft"));
  const first = rows("check", component);
  for (const match of first.stdout.matchAll(/^BLOCKED row ([0-9]+) "/gm)) must(`rows.ts resolve --row ${match[1] ?? ""}`, rows("resolve", component, "--row", match[1] ?? "", "--choice", "keep-lean", "--by", ROWS_BY, "--draft"));
  must("rows.ts check", rows("check", component));
}

function withEnv<T>(env: Readonly<Record<string, string>>, body: () => T): T {
  const saved = new Map(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  try {
    return body();
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

/**
 * Freezes the folder as it is now, the way the kit does: lakefile.toml, a read-back bundle, one
 * reading per goal recorded as `same`, the rows answered as Lean answers them (every goal approved
 * without rows when the fixture has no Check.lean; the rows have their own tests,
 * tests/lean/rows/), then the freeze of a draft. `scratch` holds the bundle and the reading files
 * and is removed afterwards. Throws when a tool refuses, with what it printed.
 */
export function freezeAsTheKitWould(dir: string, scratch: string = join(dirname(dir), "..", "freeze-scratch")): void {
  const component = basename(dir);
  const componentsDir = dirname(dir);
  const written = writeLakefile(dir, component, listComponentFiles(dir, { frozen: [] }).files);
  if (!written.ok) throw new Error(`lakefile: ${written.detail}`);
  const manifest = readManifest(dir);
  if (!manifest.ok) throw new Error(`manifest: ${manifest.problems.join("; ")}`);
  const env = { FACTORY_TRANSIENT_DIR: join(scratch, "transient") };
  const tool = (what: string, outcome: { code: number; stdout: string; stderr: string }): void => {
    if (outcome.code !== 0) throw new Error(`${what} refused the fixture: ${outcome.stdout}${outcome.stderr}`);
  };
  try {
    mkdirSync(scratch, { recursive: true });
    tool("read-back.ts bundle", runReadBackBin(["bundle", component, "--components-dir", componentsDir], env));
    for (const goal of manifest.value.goals) {
      const reading = join(scratch, `goal-${goal.id}.txt`);
      writeFileSync(reading, `Goal ${goal.id}\nGuarantees: what the sentence of goal ${goal.id} says, as a fixture's stand-in for a reader.\n`);
      tool(`read-back.ts record --goal ${goal.id}`, runReadBackBin(["record", component, "--goal", String(goal.id), "--reading", reading, "--comparison", "same", "--by", "the gate's tests", "--components-dir", componentsDir], env));
    }
    answerRowsAsLeanDoes(componentsDir, component, env);
    tool("freeze.ts", withEnv(env, () => runFreezeBin([component, "--approved-by", APPROVED_BY, "--draft-answers", "--components-dir", componentsDir])));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function assemble(layers: readonly string[], options: AssembleOptions = {}): Assembly {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-gate-")));
  const componentsDir = join(root, "components");
  const dir = join(componentsDir, COMPONENT);
  mkdirSync(dir, { recursive: true });
  for (const layer of layers) copyLayer(layer, dir);
  options.beforeFreeze?.(dir);
  freezeAsTheKitWould(dir, join(root, "freeze-scratch"));
  options.afterFreeze?.(dir);
  return { root, componentsDir, dir, transient: join(root, "transient"), verdictFile: join(root, "verdict.json") };
}

export function dispose(assembly: Assembly): void {
  rmSync(assembly.root, { recursive: true, force: true });
}

export type GateResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** The verdict file, read back with the report's strict reader. */
  readonly verdict: Verdict;
  /** The bytes of the verdict file. */
  readonly json: string;
};

/** The arguments every test passes: the component, where it is, and where the verdict goes. */
export function gateArgs(gate: GateName, assembly: Assembly, extra: readonly string[] = []): string[] {
  return [gate, COMPONENT, "--components-dir", assembly.componentsDir, "--json", assembly.verdictFile, ...extra];
}

/** Runs the gate's command line code in this process, with its transient folder inside the test's temp folder. */
export function gate(name: GateName, assembly: Assembly, extra: readonly string[] = []): GateResult {
  const before = process.env["FACTORY_TRANSIENT_DIR"];
  process.env["FACTORY_TRANSIENT_DIR"] = assembly.transient;
  try {
    const outcome = run(gateArgs(name, assembly, extra));
    if (outcome.code === 2) throw new Error(`the gate could not run: ${outcome.stderr}`);
    const json = readFileSync(assembly.verdictFile, "utf8");
    const parsed = parseVerdict(json, { component: COMPONENT, gate: name });
    if (!parsed.ok) throw new Error(`the verdict file is not one the report accepts: ${parsed.problems.join("; ")}`);
    return { code: outcome.code, stdout: outcome.stdout, stderr: outcome.stderr, verdict: parsed.value, json };
  } finally {
    if (before === undefined) delete process.env["FACTORY_TRANSIENT_DIR"];
    else process.env["FACTORY_TRANSIENT_DIR"] = before;
  }
}

/** Runs the gate as its own process, the way `make` does: `node bin/gate.ts ...`. */
export function gateProcess(name: GateName, assembly: Assembly, extra: readonly string[] = []): { code: number | null; stdout: string; stderr: string; json: string } {
  const env: Record<string, string> = { HOME: process.env["HOME"] ?? "", PATH: "/usr/bin:/bin", FACTORY_TRANSIENT_DIR: assembly.transient };
  const elan = process.env["ELAN_HOME"];
  if (elan !== undefined) env["ELAN_HOME"] = elan;
  const result = runTool(process.execPath, [GATE_BIN, ...gateArgs(name, assembly, extra)], { cwd: assembly.root, timeoutMs: 600_000, env });
  if (result.kind === "spawn-error") throw new Error(`node did not start: ${result.code}`);
  return { code: result.kind === "exited" ? result.status : null, stdout: result.stdout, stderr: result.stderr, json: readFileSync(assembly.verdictFile, "utf8") };
}

/** The ids of the gate's own checks, in the brief's order; every other id is a line of the auditor. */
export const GATE_IDS: readonly string[] = ["toolchain", "kit", "layout", "manifest", "frozen", "approval", "sentences", "scan", "table", "build", "audit", "kernel", "kernel-independent", "frozen-after", "goals", "wrong-versions", "rows", "answers"];

export function gateOwnIds(verdict: Verdict): string[] {
  return verdict.checks.map((line) => line.id).filter((id) => GATE_IDS.includes(id));
}

export function failing(verdict: Verdict): string[] {
  return verdict.checks.filter((check) => !check.ok).map((check) => check.id);
}

export function firstFailing(verdict: Verdict): string | null {
  return failing(verdict)[0] ?? null;
}

export function check(verdict: Verdict, id: string): Check {
  const found = verdict.checks.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`no check ${id} among: ${verdict.checks.map((candidate) => candidate.id).join(", ")}`);
  return found;
}

/** The folders left under the gate's transient folder: none unless --keep was given. */
export function treesLeft(assembly: Assembly): string[] {
  try {
    return listFiles(assembly.transient, "", () => true);
  } catch {
    return [];
  }
}
