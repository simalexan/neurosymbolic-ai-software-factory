// The connect tools (steps 13 and 14 of FACTORY.md).
//
//   connect.ts table <component> [--check] [--components-dir <dir>]
//     Generates Table.lean from connect/table.json, the one data file the Lean files and the
//     production code both read. With --check it writes nothing and fails when Table.lean is not
//     byte for byte what the generator gives (a component with no table passes).
//   connect.ts observed <component> [--check] [--components-dir <dir>]
//     Generates Observed.lean from connect/observed.json, which the production harness writes
//     (bin/observe.ts), and from the implementation type of factory.json. With --check it writes
//     nothing and fails like the connect gate's `observed` check. It runs no production code.
//   connect.ts contracts <component> [--components-dir <dir>]
//     Lists each `Assumption:` line of Spec.lean with the contract test files under
//     connect/contracts/ whose first line is `// Assumption: <sentence>`.
//
// Exit: 0 pass; 1 fail (an invalid table, a stale Table.lean, an invalid observed step, a stale
//       Observed.lean, an abstraction nobody approved, an assumption with no contract test, a test
//       that names no assumption); 2 usage, or no such component.
//
// Neither command runs anything: no Lean, no test. Contract tests run against the real service,
// and neither this tool nor the gate ever runs them.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { listComponentFiles } from "../src/component/files.ts";
import { checkLakefile } from "../src/component/lakefile.ts";
import { contractCoverage } from "../src/connect/contracts.ts";
import { readManifest } from "../src/component/manifest.ts";
import { ALPHA_APPROVAL, checkObservedBytes } from "../src/connect/observed-check.ts";
import { OBSERVED_JSON, throwingRows } from "../src/connect/observed-format.ts";
import { OBSERVED_LEAN, ObservedNotTotal, renderObservedLean } from "../src/connect/observed-lean.ts";
import { checkTable, readBytes } from "../src/connect/table-check.ts";
import { TABLE_JSON } from "../src/connect/table-format.ts";
import { renderTableLean, TABLE_LEAN } from "../src/connect/table-lean.ts";
import { locateComponent, splitArgs } from "../src/report/component-arg.ts";
import { readSpec } from "../src/spec/read-spec.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE =
  "usage: connect.ts table <component> [--check] [--components-dir <dir>]\n       connect.ts observed <component> [--check] [--components-dir <dir>]\n       connect.ts contracts <component> [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

function finish(lines: readonly string[], failed: boolean): Outcome {
  return { code: failed ? 1 : 0, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** `table --check`: the same answer the gate's `table` check gives. */
export function runTableCheck(dir: string): Outcome {
  const check = checkTable(dir);
  if (check.ok) return finish([`ok table ${check.detail}`], false);
  return finish(check.problems.map((problem) => `FAIL table ${problem}`), true);
}

/** `table`: writes Table.lean when connect/table.json is a valid table, and only then. */
export function runTableWrite(dir: string, component: string): Outcome {
  // The same reading as --check, so the two can never disagree about what is there. It also
  // refuses a Table.lean or a connect folder that is a symlink: nothing is written through one.
  const before = checkTable(dir);
  if (before.ok && before.table === null) return finish([`FAIL table ${TABLE_JSON} is missing: write the table first, then run this again`], true);
  if (before.table === null) return finish(before.problems.map((problem) => `FAIL table ${problem}`), true);
  const lines: string[] = [];
  if (before.ok) {
    lines.push(`ok table ${component}/${TABLE_LEAN} already is the generated text (${plural(before.table.rows.length, "row")})`);
  } else {
    try {
      writeFileSync(join(dir, TABLE_LEAN), renderTableLean(before.table));
    } catch {
      return finish([`FAIL table ${TABLE_LEAN} cannot be written`], true);
    }
    lines.push(`ok table wrote ${component}/${TABLE_LEAN} (${plural(before.table.rows.length, "row")})`);
  }
  // Table.lean is one more Lean module, and the folder's lakefile lists every module present.
  const lakefile = checkLakefile(dir, component, listComponentFiles(dir, { frozen: [] }).files);
  if (!lakefile.ok) lines.push(`note: ${lakefile.detail}; run: node .claude/factory/bin/lakefile.ts ${component} --write`);
  return finish(lines, false);
}

type Bytes = { ok: true; bytes: Uint8Array | null } | { ok: false; problem: string };

function bytesOf(dir: string, path: string): Bytes {
  const file = readBytes(join(dir, path), path);
  if (file.kind === "problem") return { ok: false, problem: file.problem };
  return { ok: true, bytes: file.kind === "bytes" ? file.bytes : null };
}

function observedCheckOf(dir: string, implementationType: string | null): ReturnType<typeof checkObservedBytes> | string[] {
  const files = [bytesOf(dir, OBSERVED_JSON), bytesOf(dir, OBSERVED_LEAN), bytesOf(dir, ALPHA_APPROVAL)];
  const problems = files.flatMap((file) => (file.ok ? [] : [file.problem]));
  if (problems.length > 0) return problems;
  const [json, lean, alpha] = files.map((file) => (file.ok ? file.bytes : null));
  return checkObservedBytes(json ?? null, lean ?? null, alpha ?? null, implementationType);
}

/**
 * `observed`: with --check, the gate's `observed` check (the freeze of connect/alpha.sha256 aside,
 * which the gate adds); without, writes Observed.lean when connect/observed.json is valid and
 * records a total step, and then says what is still wrong, such as an abstraction nobody approved.
 */
export function runObserved(dir: string, component: string, check: boolean): Outcome {
  const manifest = readManifest(dir);
  const implementationType = manifest.ok ? manifest.value.implementationType : null;
  const result = observedCheckOf(dir, implementationType);
  if (Array.isArray(result)) return finish(result.map((problem) => `FAIL observed ${problem}`), true);
  if (check || result.ok) return finish(result.ok ? [`ok observed ${result.detail}`] : result.problems.map((problem) => `FAIL observed ${problem}`), !result.ok);
  // Nothing can be generated without a valid file and a type, and nothing for a partial step.
  if (result.observed === null || implementationType === null || throwingRows(result.observed).length > 0) return finish(result.problems.map((problem) => `FAIL observed ${problem}`), true);
  let text: string;
  try {
    text = renderObservedLean(result.observed, implementationType);
  } catch (error) {
    if (error instanceof ObservedNotTotal || error instanceof TypeError) return finish([`FAIL observed ${error.message}`], true);
    throw error;
  }
  try {
    writeFileSync(join(dir, OBSERVED_LEAN), text);
  } catch {
    return finish([`FAIL observed ${OBSERVED_LEAN} cannot be written`], true);
  }
  const lines = [`ok observed wrote ${component}/${OBSERVED_LEAN} (${plural(result.observed.states.length, "abstract state")}, ${plural(result.observed.rows.length, "row")})`];
  const after = observedCheckOf(dir, implementationType);
  const still = Array.isArray(after) ? after : after.problems;
  lines.push(...still.map((problem) => `FAIL observed ${problem}`));
  // Observed.lean is one more Lean module, and the folder's lakefile lists every module present.
  const lakefile = checkLakefile(dir, component, listComponentFiles(dir, { frozen: [] }).files);
  if (!lakefile.ok) lines.push(`note: ${lakefile.detail}; run: node .claude/factory/bin/lakefile.ts ${component} --write`);
  return finish(lines, still.length > 0);
}

export function runContracts(dir: string): Outcome {
  const spec = readSpec(dir);
  if (!spec.ok) return finish([...spec.problems.map((problem) => `FAIL spec ${problem}`), `CONTRACTS fail (${plural(spec.problems.length, "problem")}: the assumptions cannot be read)`], true);
  const coverage = contractCoverage(dir, spec.value.assumptions);
  const lines: string[] = [];
  let untested = 0;
  for (const entry of coverage.assumptions) {
    const name = entry.declaration ?? `Spec.lean line ${entry.line}`;
    if (entry.tests.length === 0) {
      untested += 1;
      lines.push(`FAIL contract ${name}: no contract test names this assumption: ${entry.sentence}`);
    } else {
      lines.push(`ok contract ${name}: ${entry.tests.join(", ")}: ${entry.sentence}`);
    }
  }
  for (const problem of coverage.problems) lines.push(`FAIL contract ${problem}`);
  lines.push("note: contract tests run against the real service and were not run here; a listed file shows that a test exists, not that it passes");
  const counts = `${plural(coverage.assumptions.length, "assumption")}, ${plural(coverage.testCount, "contract test")}`;
  lines.push(coverage.ok ? `CONTRACTS pass (${counts})` : `CONTRACTS fail (${plural(untested + coverage.problems.length, "problem")}; ${counts})`);
  return finish(lines, !coverage.ok);
}

export function run(argv: readonly string[]): Outcome {
  const usage: Outcome = { code: 2, stdout: "", stderr: USAGE };
  const command = argv[0];
  if (command !== "table" && command !== "observed" && command !== "contracts") return usage;
  const args = splitArgs(argv.slice(1), command === "contracts" ? [] : ["--check"], ["--components-dir"]);
  const component = args?.words[0];
  if (args === null || component === undefined || args.words.length !== 1) return usage;
  const located = locateComponent("connect", component, args.options.get("--components-dir"));
  if (!located.ok) return { code: 2, stdout: "", stderr: located.stderr };
  if (command === "contracts") return runContracts(located.dir);
  if (command === "observed") return runObserved(located.dir, component, args.flags.has("--check"));
  return args.flags.has("--check") ? runTableCheck(located.dir) : runTableWrite(located.dir, component);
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
