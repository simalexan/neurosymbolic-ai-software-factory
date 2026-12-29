// Deterministic test driver. `node --test <glob>` exits 0 when the glob matches nothing, so this
// driver lists the *.test.ts files itself (sorted), requires at least one test to have passed,
// and prints the files, one `not ok <file>: <test>` line per failed test, and the counts (no
// durations, no absolute paths).
//
// A pass means: at least one test passed and none failed. A run in which no test ran, or in
// which every test was skipped or is a todo, is a failure and says so on the line before the
// verdict. A contract test that skips itself for lack of credentials has shown nothing, and a
// run made of such tests must not read as "the assumptions hold".
//
// --one-process loads every file into this one process instead of one process per file. The cheat
// suite runs so (the makefile passes it for tests/lean/cheats): its files share one module of the
// harness, and so one queue of gate runs, which stays full from the first file to the last instead
// of emptying at the end of each file. A file that changes process-wide state must not be run so.
// --files-at-once <n> runs n files side by side, each in its own process (tests/lean/gate, whose
// files each run one gate at a time). The `not ok` lines are put in the order of the files, so
// the output does not depend on which file ended first.
// --shard <i>/<n> runs part i of n: every n-th file of the sorted list, so that CI can give each
// part a job of its own. A part with no file in it ends `no test ran` and fails, and that is
// wanted: it means the split is wrong.
// Usage: node factory/bin/run-tests.ts <root> <dir>... [--skip <dir>]... [--one-process | --files-at-once <n>] [--shard <i>/<n>]
// Exit:  0 at least one test passed and none failed; 1 otherwise; 2 usage, or a folder that is not there.
import { run } from "node:test";
import { realpathSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { listFiles } from "../src/util/paths.ts";

export interface Summary {
  readonly files: number;
  readonly tests: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly todo: number;
  /** One line per failed test, in the order they failed: `<file>: <test name>`, the file relative to the root. */
  readonly failures?: readonly string[];
}

/** How the files run: all in this process, or each in its own, `filesAtOnce` of them side by side. */
export type RunMode = { readonly oneProcess: boolean; readonly filesAtOnce: number };

const ONE_AT_A_TIME: RunMode = { oneProcess: false, filesAtOnce: 1 };

export async function runTests(root: string, files: readonly string[], mode: RunMode = ONE_AT_A_TIME): Promise<Summary> {
  let summary: Summary = { files: files.length, tests: 0, passed: 0, failed: 0, skipped: 0, todo: 0 };
  if (files.length === 0) return summary;
  const stream = run({ files: files.map((f) => resolve(root, f)), concurrency: mode.oneProcess ? 1 : mode.filesAtOnce, cwd: root, isolation: mode.oneProcess ? "none" : "process" });
  // Node reports a file that holds no test as one passing test named after the file. That is no
  // test that ran, so such entries are counted here and taken out of the totals.
  let emptyFiles = 0;
  const failures: { file: number; line: string }[] = [];
  // Node names a file by its real path; the listed name is found through that, so no folder of this machine is printed.
  const listed = new Map<string, string>();
  for (const f of files) {
    listed.set(resolve(root, f), f);
    try {
      listed.set(realpathSync(resolve(root, f)), f);
    } catch {
      // A file that vanished is named by its base name below.
    }
  }
  const shown = (file: string | undefined): string => (file === undefined ? "?" : (listed.get(file) ?? basename(file)));
  const failed = (file: string | undefined, what: string): void => {
    const name = shown(file);
    const at = files.indexOf(name);
    failures.push({ file: at < 0 ? files.length : at, line: `${name}: ${what}` });
  };
  for await (const event of stream) {
    if (event.type === "test:pass" && event.data.nesting === 0 && event.data.file !== undefined && event.data.name === event.data.file) emptyFiles += 1;
    if (event.type === "test:fail") {
      // A file that could not be loaded fails under its own path as its name; a suite fails again after its tests and is left out.
      const whole = event.data.file !== undefined && event.data.name === event.data.file;
      if (whole) failed(event.data.file, "the file did not load or did not finish");
      else if (event.data.details.type !== "suite") failed(event.data.file, event.data.name.replace(/\s+/g, " "));
    }
    if (event.type === "test:summary" && event.data.file === undefined) {
      const c = event.data.counts;
      summary = { files: files.length, tests: c.tests, passed: c.passed, failed: event.data.success ? c.failed : Math.max(c.failed, 1), skipped: c.skipped, todo: c.todo };
    }
  }
  const taken = Math.min(emptyFiles, summary.tests, summary.passed);
  // In the order of the files, and within a file in the order its tests failed (sort is stable).
  const ordered = [...failures].sort((a, b) => a.file - b.file).map((entry) => entry.line);
  return { ...summary, tests: summary.tests - taken, passed: summary.passed - taken, failures: ordered };
}

export function verdict(s: Summary): "PASS" | "FAIL" {
  return s.passed > 0 && s.failed === 0 ? "PASS" : "FAIL";
}

/** Why a run with no failed test is still a failure, or null when the counts speak for themselves. */
export function reasonFor(s: Summary): string | null {
  if (s.failed > 0 || s.passed > 0) return null;
  return s.tests === 0 ? "no test ran" : `no test passed: ${s.skipped} skipped, ${s.todo} todo`;
}

/** Part `index` (from 1) of `of` parts. */
export type Shard = { readonly index: number; readonly of: number };

/** The files of a sorted list that belong to the part; with no part, all of them. */
export function shardOf(files: readonly string[], shard: Shard | null): string[] {
  return files.filter((_, at) => shard === null || at % shard.of === shard.index - 1);
}

/** Splits the arguments after <root> into the folders to run, the folders named by --skip, how the files run, and which part of them. */
export function parseDirs(args: readonly string[]): ({ dirs: string[]; skip: string[]; shard: Shard | null } & RunMode) | null {
  const dirs: string[] = [];
  const skip: string[] = [];
  let oneProcess = false;
  let filesAtOnce = 1;
  let shard: Shard | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;
    if (arg === "--one-process") {
      oneProcess = true;
    } else if (arg === "--files-at-once") {
      const value = args[i + 1];
      if (value === undefined || !/^[1-9][0-9]?$/.test(value)) return null;
      filesAtOnce = Number(value);
      i += 1;
    } else if (arg === "--shard") {
      const parts = /^([1-9][0-9]?)\/([1-9][0-9]?)$/.exec(args[i + 1] ?? "");
      if (parts === null || Number(parts[1]) > Number(parts[2])) return null;
      shard = { index: Number(parts[1]), of: Number(parts[2]) };
      i += 1;
    } else if (arg === "--skip") {
      const value = args[i + 1];
      if (value === undefined) return null;
      skip.push(value.replace(/\/+$/, ""));
      i += 1;
    } else if (arg.startsWith("--")) {
      return null;
    } else {
      dirs.push(arg.replace(/\/+$/, ""));
    }
  }
  // Files in one process run one after another: the two ways do not mix.
  if (dirs.length === 0 || (oneProcess && filesAtOnce > 1)) return null;
  return { dirs, skip, oneProcess, filesAtOnce, shard };
}

/** The folders of `dirs` that are not directories under `absRoot`, as they were given. */
export function missingDirs(absRoot: string, dirs: readonly string[]): string[] {
  return dirs.filter((dir) => !statSync(resolve(absRoot, dir), { throwIfNoEntry: false })?.isDirectory());
}

if (import.meta.main) {
  const [root, ...rest] = process.argv.slice(2);
  const parsed = parseDirs(rest);
  if (root === undefined || parsed === null) {
    process.stderr.write("usage: run-tests.ts <root> <dir>... [--skip <dir>]... [--one-process | --files-at-once <n>] [--shard <i>/<n>]\n");
    process.exitCode = 2;
  } else if (missingDirs(resolve(root), parsed.dirs).length > 0) {
    // One line and exit 2, not a stack trace: a folder that is not there is a usage error.
    for (const dir of missingDirs(resolve(root), parsed.dirs)) process.stderr.write(`run-tests: there is no folder ${dir} under the root given\n`);
    process.exitCode = 2;
  } else {
    const absRoot = resolve(root);
    const skipped = (p: string): boolean => parsed.skip.some((s) => p === s || p.startsWith(`${s}/`));
    const all = [...new Set(parsed.dirs.flatMap((d) => listFiles(absRoot, d, (p) => p.endsWith(".test.ts") && !skipped(p))))].sort();
    const files = shardOf(all, parsed.shard);
    const summary = await runTests(absRoot, files, parsed);
    if (parsed.shard !== null) process.stdout.write(`shard ${parsed.shard.index}/${parsed.shard.of}: ${files.length} of ${all.length} test files\n`);
    for (const f of files) process.stdout.write(`test-file ${f}\n`);
    for (const failure of summary.failures ?? []) process.stdout.write(`not ok ${failure}\n`);
    process.stdout.write(`tests ${summary.tests} passed ${summary.passed} failed ${summary.failed} skipped ${summary.skipped} todo ${summary.todo}\n`);
    const reason = reasonFor(summary);
    if (reason !== null) process.stdout.write(`${reason}\n`);
    process.stdout.write(`TESTS ${verdict(summary)}\n`);
    process.exitCode = verdict(summary) === "PASS" ? 0 : 1;
  }
}
