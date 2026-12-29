// Shared plumbing of the cheat regression suite.
//
// What a case is. The shipped sample component (workspace/components/bell) is copied into a
// throw-away components folder, ONE cheat is applied to the copy, and the real gate is run on it
// the way `make` runs it: `node bin/gate.ts <proof|evidence> bell --components-dir ...`, as its
// own process. The test then holds the verdict to red and to the id of the first failing check.
// The original sample is only ever read.
//
// What "behind the scan" is. The gate compiles nothing the scan refused, so for a cheat the scan
// stops, the first failing check says nothing about the layers after it. For those cases the
// same folder goes through the gate a second time with the scan module swapped for one that
// finds nothing (no-scan.ts, a loader hook of this test folder; the gate has no such switch).
// Every other line of that second verdict is the gate's own. It answers: if this spelling had
// slipped past the scan, which check would have stopped it? `first: null` there means none
// would: the verdict is green, and the case says whether that matters (classes.ts lists them).
//
// What a known limit is. A cheat the real gate does NOT stop. It is in the suite twice: as a test
// that holds the gate to GREEN and says why no check can answer (so nobody takes the gate for
// more than it is, and the suite fails the day this changes), and as a `todo` that says what
// closing the gap would take.
//
// The trusted core of the suite is small: the copy, `edit` (which fails unless the text it
// replaces is there exactly once, so a cheat can never silently not apply), and the comparison
// of ids. Everything else is the gate.
//
// Cost. A gate run that reaches the audit takes about ten seconds. All cases of a file start at
// once and take turns at the gate, JOBS at a time, each in a folder of its own inside the one
// temporary folder of the file, which is removed when the run ends. `make test-lean` loads every
// file of the suite into one process (run-tests.ts --one-process), so the files share this
// module and its one queue, and the queue stays full until the last case.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { parseVerdict } from "../../../src/report/verdict-file.ts";
import type { Check, GateName, Verdict } from "../../../src/types.ts";
import { listFiles } from "../../../src/util/paths.ts";
import { CLASSES } from "./classes.ts";

export const KIT = join(import.meta.dirname, "..", "..", "..");
export const WORKSPACE = join(KIT, "..");
/** The shipped sample. Read only: every case works on a copy. */
export const SAMPLE = join(WORKSPACE, "components", "bell");
export const COMPONENT = "bell";
const GATE_BIN = join(KIT, "bin", "gate.ts");
const NO_SCAN = join(import.meta.dirname, "no-scan.ts");

/**
 * How many gate runs of this process are in flight at once: of one file, or of the whole suite
 * when its files share one process. A gate run is one node process and the Lean processes it
 * starts: about one and a half processors' worth, and for a moment four leancheckers of up to
 * 353 MB each (AT_ONCE in src/gate/kernel.ts). Half the processors and at most six keeps that
 * below 9 GB when every run is at that point at once. Each run has its own tree, so the number
 * changes how long the suite takes and nothing else.
 */
const JOBS = Math.max(2, Math.min(6, Math.floor(availableParallelism() / 2)));
const GATE_TIMEOUT_MS = 540_000;

// ---------------------------------------------------------------------------------------------
// Files of a case
// ---------------------------------------------------------------------------------------------

export function read(dir: string, file: string): string {
  return readFileSync(join(dir, file), "utf8");
}

export function write(dir: string, file: string, text: string): void {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}

export function remove(dir: string, file: string): void {
  assert.equal(existsSync(join(dir, file)), true, `${file} is not in the sample, so removing it is no cheat`);
  rmSync(join(dir, file));
}

/**
 * Replaces `from` by `to` in one file. `from` must be there exactly once: a cheat that no longer
 * applies to the sample fails here, loudly, and never passes for the wrong reason.
 */
export function edit(dir: string, file: string, from: string, to: string): void {
  const text = read(dir, file);
  const parts = text.split(from);
  assert.equal(parts.length, 2, `${file} must hold this text exactly once for the cheat to apply (found ${parts.length - 1} times): ${JSON.stringify(from)}`);
  write(dir, file, parts.join(to));
}

/** Adds text at the end of a file of the sample. */
export function append(dir: string, file: string, text: string): void {
  write(dir, file, `${read(dir, file)}${text}`);
}

// ---------------------------------------------------------------------------------------------
// One gate run
// ---------------------------------------------------------------------------------------------

export type GateRun = {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly verdict: Verdict;
  /** The bytes of the verdict file. */
  readonly json: string;
  /** The ids of the failing checks, in the gate's order. */
  readonly failing: readonly string[];
};

export type GateOptions = {
  /** Swap the scan for one that finds nothing. Test-only; see the header. */
  readonly noScan?: boolean;
  /** Keep the gate's temporary tree; its place is in `keptTree`. */
  readonly keep?: boolean;
  /** Variables added to the gate's own environment: what a hostile caller would set. */
  readonly env?: Readonly<Record<string, string>>;
};

let active = 0;
const waiting: (() => void)[] = [];

function acquire(): Promise<void> {
  if (active < JOBS) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function release(): void {
  // The slot goes straight to the next in line, so no newcomer can take it in between.
  const next = waiting.shift();
  if (next !== undefined) next();
  else active -= 1;
}

function spawnGate(args: readonly string[], cwd: string, env: Record<string, string>): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [...args], { cwd, env, timeout: GATE_TIMEOUT_MS, killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024, encoding: "utf8" }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : null;
      resolve({ code, stdout, stderr });
    });
  });
}

/** Where the gate left its tree when it was asked to keep it. */
export function keptTree(run: GateRun): string {
  const found = /^gate: the temporary tree is kept at (.+)$/m.exec(run.stderr);
  if (found === null || found[1] === undefined) throw new Error(`the gate did not say where it kept its tree: ${run.stderr}`);
  return found[1];
}

/**
 * Runs the gate as its own process on `<caseRoot>/components/bell`. The verdict file is
 * `<caseRoot>/<label>.json`; the gate's transient folder is inside the case's folder too.
 */
export async function runGate(gate: GateName, caseRoot: string, label: string, options: GateOptions = {}): Promise<GateRun> {
  const verdictFile = join(caseRoot, `${label}.json`);
  const env: Record<string, string> = { HOME: process.env["HOME"] ?? "", PATH: "/usr/bin:/bin", FACTORY_TRANSIENT_DIR: join(caseRoot, "transient") };
  const elan = process.env["ELAN_HOME"];
  if (elan !== undefined) env["ELAN_HOME"] = elan;
  Object.assign(env, options.env ?? {});
  const args = [...(options.noScan === true ? ["--import", NO_SCAN] : []), GATE_BIN, gate, COMPONENT, "--components-dir", join(caseRoot, "components"), "--json", verdictFile, ...(options.keep === true ? ["--keep"] : [])];
  await acquire();
  try {
    const outcome = await spawnGate(args, caseRoot, env);
    if (outcome.code !== 0 && outcome.code !== 1) throw new Error(`the gate could not run (exit ${String(outcome.code)}): ${outcome.stderr}${outcome.stdout}`);
    const json = readFileSync(verdictFile, "utf8");
    const parsed = parseVerdict(json, { component: COMPONENT, gate });
    if (!parsed.ok) throw new Error(`the verdict file is not one the report accepts: ${parsed.problems.join("; ")}`);
    return { ...outcome, verdict: parsed.value, json, failing: parsed.value.checks.filter((line) => !line.ok).map((line) => line.id) };
  } finally {
    release();
  }
}

export function check(run: GateRun, id: string): Check {
  const found = run.verdict.checks.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`no check ${id} among: ${run.verdict.checks.map((candidate) => candidate.id).join(", ")}`);
  return found;
}

/** The failing lines as the gate printed them, for a failure message a person can act on. */
function shownFailing(run: GateRun): string {
  const lines = run.verdict.checks.filter((line) => !line.ok).map((line) => `  FAIL ${line.id} ${line.detail}`);
  return lines.length === 0 ? "  (no failing check: the verdict is green)" : lines.join("\n");
}

// ---------------------------------------------------------------------------------------------
// A case
// ---------------------------------------------------------------------------------------------

export type Place = {
  /** The folder of this case: `components/bell` and everything the gate writes for it are inside. */
  readonly caseRoot: string;
  /** `<caseRoot>/components/bell`: the copy of the sample the cheat is applied to. */
  readonly dir: string;
};

/** What stands behind the scan for a cheat the scan stops. */
export type Behind = {
  /** The first failing check with the scan taken out; null when the verdict is then GREEN, so that the scan is the only layer. */
  readonly first: string | null;
  readonly detail?: RegExp;
  /** Every failing id with the scan taken out, in the gate's order. */
  readonly failing?: readonly string[];
};

export type Seen = {
  readonly place: Place;
  /** The real gate, as shipped. */
  readonly real: GateRun;
  /** The gate with the scan taken out; only for a case that says what stands `behind`. */
  readonly behind: GateRun | null;
};

export type Cheat = {
  /** Short, unique in the suite, lowercase with dashes: the folder of the case and its name in classes.ts. */
  readonly id: string;
  /** The cheat in one line. */
  readonly what: string;
  readonly gate: GateName;
  /** Applies the ONE cheat to the copy of the sample in `place.dir`. */
  readonly plant: (place: Place) => void | Promise<void>;
  /** The id of the first failing check of the real gate: the layer that does the work. */
  readonly first: string;
  /** What the detail of that check must say. */
  readonly detail?: RegExp;
  /** Every failing id of the real gate, in the gate's order. */
  readonly failing?: readonly string[];
  /** Required when `first` is `scan`: what the gate says to the same folder with the scan taken out. */
  readonly behind?: Behind;
  /**
   * True for a cheat whose code, once it runs, writes into the case's own component folder. The
   * run behind the scan then starts only when the real gate has finished, so that the real gate
   * judges the folder as the cheat left it. Every other case is only read by both runs, which
   * therefore go side by side.
   */
  readonly writesFolder?: boolean;
  /** What a hostile caller puts into the gate's environment. */
  readonly env?: (place: Place) => Readonly<Record<string, string>>;
  /** Anything more the case has to show. */
  readonly also?: (seen: Seen) => void | Promise<void>;
};

/**
 * A cheat the gate does NOT stop, pinned so that nobody takes the gate for more than it is and
 * so that the day this changes the suite says so. The real gate is run and must be GREEN.
 */
export type Limit = {
  readonly id: string;
  /** The cheat in one line. */
  readonly what: string;
  /** Why no check of the gate can answer it, and what does stand in its way. */
  readonly why: string;
  /** What closing the gap would take. Printed as a `todo` in every run. */
  readonly gap: string;
  readonly gate: GateName;
  readonly plant: (place: Place) => void | Promise<void>;
  readonly also?: (run: GateRun, place: Place) => void | Promise<void>;
};

/** Copies the sample file by file. Dot-entries (a `.lake` somebody left in the workspace) are not copied: the gate would not read them. */
export function copySample(to: string): void {
  for (const file of listFiles(SAMPLE, "")) {
    mkdirSync(dirname(join(to, file)), { recursive: true });
    cpSync(join(SAMPLE, file), join(to, file));
  }
}

/** One temporary folder per test file; every case gets a folder of its own inside it. */
export function openSuite(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), "factory-cheats-")));
}

export function placeOf(suiteRoot: string, id: string): Place {
  const caseRoot = join(suiteRoot, id);
  return { caseRoot, dir: join(caseRoot, "components", COMPONENT) };
}

/** A fresh copy of the sample for one case. */
export function freshCopy(suiteRoot: string, id: string): Place {
  const place = placeOf(suiteRoot, id);
  mkdirSync(place.dir, { recursive: true });
  copySample(place.dir);
  return place;
}

async function observe(suiteRoot: string, cheat: Cheat): Promise<Seen> {
  const place = freshCopy(suiteRoot, cheat.id);
  await cheat.plant(place);
  const env = cheat.env?.(place);
  const real = runGate(cheat.gate, place.caseRoot, "real", env === undefined ? {} : { env });
  const startBehind = (): Promise<GateRun> => runGate(cheat.gate, place.caseRoot, "behind", env === undefined ? { noScan: true } : { noScan: true, env });
  const behind: Promise<GateRun | null> = cheat.behind === undefined ? Promise.resolve(null) : cheat.writesFolder === true ? real.then(startBehind) : startBehind();
  const [realEnded, behindEnded] = await Promise.allSettled([real, behind]);
  if (realEnded.status === "rejected") throw realEnded.reason;
  if (behindEnded.status === "rejected") throw behindEnded.reason;
  return { place, real: realEnded.value, behind: behindEnded.value };
}

function holdRed(run: GateRun, which: string): void {
  assert.equal(run.verdict.verdict, "red", `${which}: the verdict must be red\n${run.stdout}`);
  assert.equal(run.code, 1, `${which}: a red verdict exits 1`);
  assert.equal(run.stdout.endsWith("VERDICT red\n"), true, `${which}: the last line must be VERDICT red`);
}

async function judge(cheat: Cheat, seen: Seen): Promise<void> {
  const { real, behind } = seen;
  holdRed(real, "the gate");
  assert.equal(real.failing[0], cheat.first, `the first failing check of the gate\n${shownFailing(real)}`);
  if (cheat.detail !== undefined) assert.match(check(real, cheat.first).detail, cheat.detail);
  if (cheat.failing !== undefined) assert.deepEqual(real.failing, cheat.failing, `every failing check of the gate\n${shownFailing(real)}`);

  if (cheat.first === "scan") assert.notEqual(cheat.behind, undefined, "a case the scan stops must say what stands behind the scan");
  if (cheat.behind !== undefined && behind !== null) {
    // The swap took effect, and it took nothing else out: the scan line is ok, every other line is the gate's.
    assert.equal(check(behind, "scan").ok, true, "with the scan taken out its line reads ok");
    if (cheat.behind.first === null) {
      assert.equal(behind.verdict.verdict, "green", `behind the scan nothing stops this cheat, and the case says so; but a check failed:\n${shownFailing(behind)}`);
      assert.equal(behind.code, 0);
    } else {
      holdRed(behind, "the gate without its scan");
      assert.equal(behind.failing[0], cheat.behind.first, `the first failing check behind the scan\n${shownFailing(behind)}`);
      if (cheat.behind.detail !== undefined) assert.match(check(behind, cheat.behind.first).detail, cheat.behind.detail);
    }
    if (cheat.behind.failing !== undefined) assert.deepEqual(behind.failing, cheat.behind.failing, `every failing check behind the scan\n${shownFailing(behind)}`);
  }
  await cheat.also?.(seen);
}

type Settled<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown };

function settle<T>(work: Promise<T>): Promise<Settled<T>> {
  return work.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

/**
 * Declares the tests of one class: one test that holds the class to its row of the table in
 * classes.ts, then one test per case. All cases start at once and take turns at the gate, JOBS
 * at a time; each test waits for its own case, so one case that breaks fails one test.
 */
export function declare(classId: string, cheats: readonly Cheat[], limits: readonly Limit[] = []): void {
  const suiteRoot = openSuite();
  after(() => rmSync(suiteRoot, { recursive: true, force: true }));

  test(`${classId}: the table in classes.ts lists exactly these cases and these layers`, () => {
    const row = CLASSES.find((candidate) => candidate.id === classId);
    assert.notEqual(row, undefined, `classes.ts has no class ${classId}`);
    if (row === undefined) return;
    assert.deepEqual(
      cheats.map((cheat) => cheat.id),
      row.cases,
    );
    assert.equal(new Set(row.cases).size, row.cases.length, "a case id is used twice");
    assert.deepEqual(sortedUnique(cheats.map((cheat) => cheat.first)), sortedUnique(row.first), "the layers that fail first, as the table names them");
    const behind = cheats.flatMap((cheat) => (cheat.behind === undefined ? [] : [cheat.behind.first ?? "nothing"]));
    assert.deepEqual(sortedUnique(behind), sortedUnique(row.behind), "the layers behind the scan, as the table names them");
    assert.deepEqual(
      limits.map((limit) => limit.id),
      row.limits ?? [],
      "the known limits, as the table names them",
    );
  });

  const pending = cheats.map((cheat) => settle(observe(suiteRoot, cheat)));
  cheats.forEach((cheat, index) => {
    test(`${cheat.id}: ${cheat.what}`, async () => {
      const seen = await pending[index];
      if (seen === undefined) throw new Error("no run for this case");
      if (!seen.ok) throw seen.error;
      await judge(cheat, seen.value);
    });
  });

  const pendingLimits = limits.map((limit) =>
    settle(
      (async () => {
        const place = freshCopy(suiteRoot, limit.id);
        await limit.plant(place);
        return { place, run: await runGate(limit.gate, place.caseRoot, "real") };
      })(),
    ),
  );
  limits.forEach((limit, index) => {
    test(`KNOWN LIMIT ${limit.id}: ${limit.what}: the gate is GREEN. ${limit.why}`, async () => {
      const seen = await pendingLimits[index];
      if (seen === undefined) throw new Error("no run for this case");
      if (!seen.ok) throw seen.error;
      const { run, place } = seen.value;
      assert.equal(run.verdict.verdict, "green", `this limit no longer holds: the gate now objects. Move the case to the red ones and say which check answers.\n${shownFailing(run)}`);
      assert.equal(run.code, 0);
      await limit.also?.(run, place);
    });
    test.todo(`GAP ${limit.id}: ${limit.gap}`);
  });
}
