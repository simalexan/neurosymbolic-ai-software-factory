// Runs a component's adapter and writes connect/observed.json, or (check) runs it again and
// compares the bytes: the CI re-run. It runs production's code with the caller's rights. The gate
// never calls this.
//
// The production block:
// - commit: `git rev-parse HEAD` of the repository that holds the adapter, and then the folder of
//   the adapter must be clean (no change, no untracked file), so that the commit names the code
//   that ran. null when there is no commit to record: the adapter's folder is in no git
//   repository, or the repository has no commit yet. Every line that reports the run says so.
// - alpha: SHA-256 of the adapter file's bytes: the abstraction a person approves.
// - harness: SHA-256 over the listing "<sha256>  <path>" of the kit files that search and write.
//
// The check, with a recorded commit: the commit exists; the adapter's folder is clean and the same
// as at that commit; the harness run now writes exactly the bytes of the file. With no recorded
// commit: the harness run on the working tree as it is writes exactly the bytes of the file, and
// that is all it shows: nothing ties the run to a version of the code. It never checks that the
// code is the one being deployed: the report says at which commit, if any, production was observed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { atCommit, OBSERVED_JSON, parseObserved, renderObserved, type ObservedFile } from "../connect/observed-format.ts";
import { runTool } from "../util/run-tool.ts";
import { observe, type Adapter } from "./observe.ts";

const KIT = join(import.meta.dirname, "..", "..");
/** The kit files that make up the harness, relative to the kit folder. */
export const HARNESS_FILES: readonly string[] = ["src/connect/observed-format.ts", "src/observe/observe.ts", "src/observe/run.ts", "src/util/stable-json.ts"];

function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function harnessDigest(): string {
  const listing = HARNESS_FILES.map((path) => `${sha256(readFileSync(join(KIT, path)))}  ${path}\n`).join("");
  return sha256(listing);
}

type Git = { kind: "ran"; ok: boolean; out: string } | { kind: "not-run" };

function git(dir: string, args: readonly string[]): Git {
  const result = runTool("git", ["-C", dir, ...args], { cwd: dir, timeoutMs: 60_000, env: { PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin", HOME: process.env["HOME"] ?? "/" } });
  return result.kind === "exited" ? { kind: "ran", ok: result.status === 0, out: result.stdout.trim() } : { kind: "not-run" };
}

function ran(result: Git): boolean {
  return result.kind === "ran" && result.ok;
}

/** Where the adapter's folder stands: in no repository, in one with no commit yet, or at a commit. */
export type Repository = { kind: "none" } | { kind: "no-commit"; top: string } | { kind: "commit"; top: string; head: string } | { kind: "git-failed" };

export function repositoryOf(dir: string): Repository {
  const top = git(dir, ["rev-parse", "--show-toplevel"]);
  if (top.kind === "not-run") return { kind: "git-failed" };
  if (!top.ok) return { kind: "none" };
  const head = git(dir, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (head.kind === "not-run") return { kind: "git-failed" };
  if (!head.ok || !/^[0-9a-f]{40}$/.test(head.out)) return { kind: "no-commit", top: top.out };
  return { kind: "commit", top: top.out, head: head.out };
}

export type RunResult = { code: 0 | 1 | 2; lines: string[]; text: string | null };

async function loadAdapter(path: string): Promise<Adapter<unknown, unknown, unknown> | string> {
  try {
    const module = (await import(pathToFileURL(path).href)) as { default?: Adapter<unknown, unknown, unknown> };
    return module.default ?? "the adapter has no default export";
  } catch (error) {
    return `the adapter could not be loaded: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
  }
}

/**
 * The commit to record. `recorded` is undefined when writing (take HEAD, or null when there is no
 * commit), and the commit the file holds when checking (a commit id, or null for none).
 */
function commitFor(dir: string, recorded: string | null | undefined): { commit: string | null; notes: string[] } | RunResult {
  const repository = repositoryOf(dir);
  if (repository.kind === "git-failed") return { code: 2, lines: ["FAIL observe git could not be run, so it cannot be told whether the adapter's folder is under version control"], text: null };
  // No commit was recorded: the bytes of the working tree as it is are all there is to compare.
  // The note names no commit: a report quotes it, and a hash there would go stale at every commit.
  if (recorded === null) {
    const notes = repository.kind === "commit" ? [`note: the repository now has a commit, and ${OBSERVED_JSON} records none: run the harness again to record one`] : [];
    return { commit: null, notes };
  }
  if (repository.kind !== "commit") {
    if (recorded !== undefined) return { code: 1, lines: [`FAIL observe the recorded commit ${recorded} is not in this repository: the adapter's folder is ${repository.kind === "none" ? "in no git repository" : "in a repository with no commit"}`], text: null };
    return { commit: null, notes: [] };
  }
  const status = git(dir, ["status", "--porcelain", "--untracked-files=all", "--", "."]);
  if (!ran(status) || (status.kind === "ran" && status.out !== "")) {
    return { code: 1, lines: [`FAIL observe the production folder ${relative(repository.top, dir) || "."} has changes that are not committed: commit them, so that the commit names the code that runs`], text: null };
  }
  if (recorded === undefined) return { commit: repository.head, notes: [] };
  if (!ran(git(dir, ["cat-file", "-e", `${recorded}^{commit}`]))) return { code: 1, lines: [`FAIL observe the recorded commit ${recorded} is not in this repository`], text: null };
  if (!ran(git(dir, ["diff", "--quiet", recorded, "--", "."]))) return { code: 1, lines: [`FAIL observe the production folder changed after the recorded commit ${recorded}: observed.json is about older code; run the harness again`], text: null };
  return { commit: recorded, notes: [] };
}

/**
 * Runs the adapter at `adapterPath` for `component`. `recordedCommit` is undefined to write (take
 * HEAD, or record no commit when there is none), and the file's commit, or null, to check.
 */
export async function runHarness(component: string, adapterPath: string, recordedCommit: string | null | undefined): Promise<RunResult> {
  const where = commitFor(dirname(adapterPath), recordedCommit);
  if ("code" in where) return where;
  const commit = where.commit;
  const adapter = await loadAdapter(adapterPath);
  if (typeof adapter === "string") return { code: 2, lines: [`FAIL observe ${adapter}`], text: null };
  if (adapter.component !== component) return { code: 2, lines: [`FAIL observe the adapter is for component ${JSON.stringify(adapter.component)}, not ${component}`], text: null };
  const observation = observe(adapter);
  if (!observation.ok) return { code: 1, lines: [...observation.findings.map((finding) => `FAIL observe ${finding}`), `OBSERVE refused (${observation.findings.length} findings): no observed.json is written`], text: null };
  const file: ObservedFile = {
    observed: 1,
    component,
    production: { commit, harness: harnessDigest(), alpha: sha256(readFileSync(adapterPath)) },
    calls: observation.calls,
    views: observation.views,
    states: observation.states,
    rows: observation.rows,
    traces: observation.traces,
    histories: observation.histories,
  };
  const text = renderObserved(file);
  const parsed = parseObserved(text);
  if (!parsed.ok) return { code: 2, lines: [`FAIL observe the harness wrote a file its own reader refuses: ${parsed.problems[0] ?? ""}`], text: null };
  const thrown = observation.rows.filter((row) => "throws" in row).length;
  const lines = [
    `ok observe ${observation.states.length} abstract states, ${observation.calls.length} calls, ${observation.rows.length} rows, ${observation.traces.length} traces replayed, every history of up to ${observation.histories.depth} calls run (${observation.histories.runs} steps), ${atCommit(commit)}`,
    ...where.notes,
    ...(thrown > 0 ? [`note: production's step threw on ${thrown} rows: a partial step, recorded as a finding; Observed.lean will not be a handler`] : []),
  ];
  return { code: 0, lines, text };
}
