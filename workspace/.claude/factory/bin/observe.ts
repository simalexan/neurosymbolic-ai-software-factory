// The production harness (step 13, the observed step).
//
//   observe.ts <component> [--adapter <file>] [--check] [--components-dir <dir>]
//     Runs the component's adapter: production's own step on every abstract state and call that
//     can be reached, through the approved abstraction, and writes connect/observed.json. With
//     --check it writes nothing: it runs the harness again and fails unless the bytes are the same.
//     That is the CI re-run; the gate never runs production. With a recorded commit, the adapter's
//     folder must be unchanged since that commit; with none recorded (no repository around the
//     adapter, or no commit yet), the working tree as it is must give the same bytes, and the
//     lines say that no commit ties the run to a version of the code.
//     The adapter, without --adapter: the file connect/alpha.sha256 approves, its path read from
//     the workspace folder (the one that holds components/); before an approval exists,
//     components/<component>/connect/production/alpha.ts, the sample's stand-in for production.
//
// Exit: 0 written, or the same bytes; 1 a finding (the abstraction hides state, a dirty or changed
//       production folder, bytes that differ); 2 usage, no such component, no adapter, git that
//       cannot be run.
//
// It runs production's code, in this process, with your rights.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ALPHA_APPROVAL, readAlphaApproval } from "../src/connect/observed-check.ts";
import { atCommit, OBSERVED_JSON, parseObserved } from "../src/connect/observed-format.ts";
import { componentsDir } from "../src/component/workspace.ts";
import { runHarness } from "../src/observe/run.ts";
import { locateComponent, splitArgs } from "../src/report/component-arg.ts";

const USAGE = "usage: observe.ts <component> [--adapter <file>] [--check] [--components-dir <dir>]\n";
/** The sample's stand-in for production keeps its adapter here, relative to the component folder. */
export const STAND_IN_ADAPTER = "connect/production/alpha.ts";

function firstDifferentLine(a: string, b: string): number {
  const left = a.split("\n");
  const right = b.split("\n");
  let line = 0;
  while (line < left.length && line < right.length && left[line] === right[line]) line += 1;
  return line + 1;
}

/** The adapter to run, and how to name it in a line that says it is missing. */
function adapterPath(given: string | undefined, dir: string, componentsOverride: string | undefined): { path: string; shown: string } {
  if (given !== undefined) return { path: resolve(given), shown: given };
  const approvalFile = join(dir, ALPHA_APPROVAL);
  if (existsSync(approvalFile)) {
    const approval = readAlphaApproval(readFileSync(approvalFile));
    if (typeof approval !== "string") return { path: resolve(dirname(componentsDir(componentsOverride)), approval.path), shown: `${approval.path} (the adapter ${ALPHA_APPROVAL} approves)` };
  }
  return { path: join(dir, STAND_IN_ADAPTER), shown: STAND_IN_ADAPTER };
}

export async function main(argv: readonly string[]): Promise<number> {
  const args = splitArgs(argv, ["--check"], ["--adapter", "--components-dir"]);
  const component = args?.words[0];
  if (args === null || component === undefined || args.words.length !== 1) {
    process.stderr.write(USAGE);
    return 2;
  }
  const located = locateComponent("observe", component, args.options.get("--components-dir"));
  if (!located.ok) {
    process.stderr.write(located.stderr);
    return 2;
  }
  const adapter = adapterPath(args.options.get("--adapter"), located.dir, args.options.get("--components-dir"));
  if (!existsSync(adapter.path)) {
    process.stderr.write(`observe: no adapter at ${adapter.shown}\n`);
    return 2;
  }
  const target = join(located.dir, OBSERVED_JSON);
  const print = (lines: readonly string[]): void => {
    process.stdout.write(lines.map((line) => `${line}\n`).join(""));
  };

  if (!args.flags.has("--check")) {
    const result = await runHarness(component, adapter.path, undefined);
    print(result.lines);
    if (result.text === null) return result.code;
    writeFileSync(target, result.text);
    print([`wrote ${component}/${OBSERVED_JSON}`, `next: node .claude/factory/bin/connect.ts observed ${component}`]);
    return 0;
  }

  if (!existsSync(target)) {
    print([`FAIL observed-rerun ${OBSERVED_JSON} is missing: there is nothing to check`, "OBSERVED-RERUN fail"]);
    return 1;
  }
  const recordedText = readFileSync(target, "utf8");
  const recorded = parseObserved(recordedText);
  if (!recorded.ok) {
    print([...recorded.problems.map((problem) => `FAIL observed-rerun ${problem}`), "OBSERVED-RERUN fail"]);
    return 1;
  }
  const commit = recorded.value.production.commit;
  const result = await runHarness(component, adapter.path, commit);
  if (result.text === null) {
    print([...result.lines, "OBSERVED-RERUN fail"]);
    return result.code === 2 ? 2 : 1;
  }
  if (result.text !== recordedText) {
    const again = parseObserved(result.text);
    const fields = again.ok ? (["harness", "alpha"] as const).filter((key) => again.value.production[key] !== recorded.value.production[key]) : [];
    const why = fields.length > 0 ? `production.${fields.join(" and production.")} differ` : `first difference at line ${firstDifferentLine(result.text, recordedText)}`;
    print([...result.lines, `FAIL observed-rerun the harness ${atCommit(commit)} writes other bytes than ${OBSERVED_JSON} (${why}): the file was not written by this harness from this production`, "OBSERVED-RERUN fail"]);
    return 1;
  }
  print([...result.lines, `ok observed-rerun the harness ${atCommit(commit)} writes ${OBSERVED_JSON} byte for byte`, "OBSERVED-RERUN pass"]);
  return 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
