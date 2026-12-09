// observe.ts as its own process, on an adapter in a throw-away folder: the commit it records, and
// the re-run (--check) in each state of version control. With no repository around the adapter, or
// one with no commit yet, the file records "commit": null, every line says that no commit was
// recorded, and the re-run compares the bytes the working tree gives now. With a commit, the
// adapter's folder must be clean and unchanged since the recorded commit.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parseObserved } from "../../src/connect/observed-format.ts";
import { runTool } from "../../src/util/run-tool.ts";

const KIT = join(import.meta.dirname, "..", "..");
const BIN = join(KIT, "bin", "observe.ts");
const NO_COMMIT = "with no commit recorded (no repository around the adapter, or no commit yet)";

const PRODUCTION = `export function step(record, message) {
  if (message === "noise") return { record, response: "silent" };
  return record.armed ? { record: { armed: false }, response: "ring" } : { record, response: "silent" };
}
`;
const RINGS_TWICE = `export function step(record, message) {
  if (message === "noise") return { record, response: "silent" };
  return { record: { armed: false }, response: "ring" };
}
`;
const ADAPTER = `import { step } from "./production.ts";
export default {
  component: "bell",
  production: { init: () => ({ armed: true }), step },
  alpha: { state: (record) => ({ rung: !record.armed }), response: (response) => response },
  gamma: { state: (abstract) => [{ armed: abstract.rung !== true }], call: (call) => [call] },
  calls: ["press", "noise"],
  views: { rung: { type: "bool", of: (record) => !record.armed } },
  traces: [],
  historyDepth: 3,
  maxStates: 10,
};
`;

type Ran = { code: number; stdout: string; stderr: string };

function tool(command: string, args: readonly string[], cwd: string): Ran {
  const result = runTool(command, args, { cwd, timeoutMs: 60_000, env: { PATH: [dirname(process.execPath), "/usr/bin", "/bin", "/usr/local/bin", "/opt/homebrew/bin"].join(":"), HOME: process.env["HOME"] ?? "/" } });
  assert.equal(result.kind, "exited", `${command} ${args.join(" ")} did not end by itself`);
  return result.kind === "exited" ? { code: result.status, stdout: result.stdout, stderr: result.stderr } : { code: -1, stdout: "", stderr: "" };
}

function git(cwd: string, ...args: string[]): void {
  const ran = tool("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], cwd);
  assert.equal(ran.code, 0, `git ${args.join(" ")}: ${ran.stderr}`);
}

/** A workspace with an empty component `bell` and the adapter in `prod/`, outside components/. */
function withSetup(body: (paths: { root: string; components: string; prod: string; adapter: string; observed: string }) => void): void {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-observe-")));
  try {
    const components = join(root, "components");
    mkdirSync(join(components, "bell", "connect"), { recursive: true });
    const prod = join(root, "prod");
    mkdirSync(prod);
    writeFileSync(join(prod, "production.ts"), PRODUCTION);
    writeFileSync(join(prod, "alpha.ts"), ADAPTER);
    body({ root, components, prod, adapter: join(prod, "alpha.ts"), observed: join(components, "bell", "connect", "observed.json") });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function observe(paths: { root: string; components: string; adapter: string }, ...extra: string[]): Ran {
  return tool(process.execPath, [BIN, "bell", "--adapter", paths.adapter, "--components-dir", paths.components, ...extra], paths.root);
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

test("no repository around the adapter: no commit is recorded, the lines say so, and the re-run compares the working tree's bytes", () => {
  withSetup((paths) => {
    assert.equal(tool("git", ["rev-parse", "--show-toplevel"], paths.prod).code === 0, false, "the temp folder must lie in no repository");
    const written = observe(paths);
    assert.equal(written.code, 0, written.stdout + written.stderr);
    assert.deepEqual(lines(written.stdout), [
      `ok observe 2 abstract states, 2 calls, 4 rows, 0 traces replayed, every history of up to 3 calls run (14 steps), ${NO_COMMIT}`,
      "wrote bell/connect/observed.json",
      "next: node .claude/factory/bin/connect.ts observed bell",
    ]);
    const file = parseObserved(readFileSync(paths.observed, "utf8"));
    assert.ok(file.ok);
    assert.equal(file.value.production.commit, null);
    assert.match(readFileSync(paths.observed, "utf8"), /"commit":null/);

    const again = observe(paths, "--check");
    assert.equal(again.code, 0, again.stdout);
    assert.deepEqual(lines(again.stdout).slice(-2), [`ok observed-rerun the harness ${NO_COMMIT} writes connect/observed.json byte for byte`, "OBSERVED-RERUN pass"]);

    // Production changed in the working tree: the bytes differ, and nothing ties the file to older code.
    writeFileSync(join(paths.prod, "production.ts"), RINGS_TWICE);
    const changed = observe(paths, "--check");
    assert.equal(changed.code, 1);
    assert.deepEqual(lines(changed.stdout).slice(-2), [
      `FAIL observed-rerun the harness ${NO_COMMIT} writes other bytes than connect/observed.json (first difference at line 14): the file was not written by this harness from this production`,
      "OBSERVED-RERUN fail",
    ]);
  });
});

test("a repository with no commit yet: no commit is recorded either", () => {
  withSetup((paths) => {
    git(paths.prod, "init", "-q");
    const written = observe(paths);
    assert.equal(written.code, 0, written.stdout + written.stderr);
    assert.match(lines(written.stdout)[0] ?? "", new RegExp(`${NO_COMMIT.replace(/[()]/g, "\\$&")}$`));
    assert.match(readFileSync(paths.observed, "utf8"), /"commit":null/);
    assert.equal(observe(paths, "--check").code, 0);
  });
});

test("with a commit: it is recorded; the re-run needs the folder clean and unchanged since; a file with no commit is still checked, with a note", () => {
  withSetup((paths) => {
    git(paths.prod, "init", "-q");
    // A file with no commit, written before the first commit.
    assert.equal(observe(paths).code, 0);
    const noCommitText = readFileSync(paths.observed, "utf8");
    git(paths.prod, "add", ".");
    git(paths.prod, "commit", "-q", "-m", "production");
    const head = tool("git", ["rev-parse", "HEAD"], paths.prod).stdout.trim();

    const old = observe(paths, "--check");
    assert.equal(old.code, 0, old.stdout);
    assert.ok(lines(old.stdout).includes("note: the repository now has a commit, and connect/observed.json records none: run the harness again to record one"), old.stdout);
    assert.ok(!old.stdout.includes(head), "the note names no commit, so a report that quotes it stays true across commits");

    const written = observe(paths);
    assert.equal(written.code, 0, written.stdout);
    assert.match(lines(written.stdout)[0] ?? "", new RegExp(`at commit ${head}$`));
    assert.notEqual(readFileSync(paths.observed, "utf8"), noCommitText);
    const checked = observe(paths, "--check");
    assert.equal(checked.code, 0, checked.stdout);
    assert.equal(lines(checked.stdout).at(-2), `ok observed-rerun the harness at commit ${head} writes connect/observed.json byte for byte`);

    // An uncommitted change: neither a write nor a re-run.
    writeFileSync(join(paths.prod, "production.ts"), RINGS_TWICE);
    for (const run of [observe(paths), observe(paths, "--check")]) {
      assert.equal(run.code, 1);
      assert.equal(lines(run.stdout)[0], "FAIL observe the production folder . has changes that are not committed: commit them, so that the commit names the code that runs");
    }
    // Committed: the file is about older code.
    git(paths.prod, "commit", "-q", "-am", "rings twice");
    const later = observe(paths, "--check");
    assert.equal(later.code, 1);
    assert.deepEqual(lines(later.stdout), [`FAIL observe the production folder changed after the recorded commit ${head}: observed.json is about older code; run the harness again`, "OBSERVED-RERUN fail"]);
  });
});

test("a recorded commit the repository does not hold, or with no repository at all, fails the re-run", () => {
  withSetup((paths) => {
    assert.equal(observe(paths).code, 0);
    const text = readFileSync(paths.observed, "utf8").replace('"commit":null', `"commit":"${"a".repeat(40)}"`);
    writeFileSync(paths.observed, text);
    const run = observe(paths, "--check");
    assert.equal(run.code, 1);
    assert.deepEqual(lines(run.stdout), [`FAIL observe the recorded commit ${"a".repeat(40)} is not in this repository: the adapter's folder is in no git repository`, "OBSERVED-RERUN fail"]);
  });
});

test("without --adapter the re-run takes the adapter connect/alpha.sha256 approves, read from the workspace folder", () => {
  withSetup((paths) => {
    assert.equal(observe(paths).code, 0);
    const hash = tool("shasum", ["-a", "256", "prod/alpha.ts"], paths.root).stdout;
    writeFileSync(join(paths.components, "bell", "connect", "alpha.sha256"), hash);
    const run = tool(process.execPath, [BIN, "bell", "--check", "--components-dir", paths.components], paths.prod);
    assert.equal(run.code, 0, run.stdout + run.stderr);
    assert.equal(lines(run.stdout).at(-1), "OBSERVED-RERUN pass");
    // With no approval and no stand-in there is no adapter to run.
    rmSync(join(paths.components, "bell", "connect", "alpha.sha256"));
    const none = tool(process.execPath, [BIN, "bell", "--check", "--components-dir", paths.components], paths.root);
    assert.equal(none.code, 2);
    assert.equal(none.stderr, "observe: no adapter at connect/production/alpha.ts\n");
  });
});

test("usage errors and what cannot run exit 2", () => {
  withSetup((paths) => {
    for (const args of [[], ["bell", "bell"], ["bell", "--check", "--check"], ["bell", "--adapter"], ["bell", "--frozen"]]) {
      const run = tool(process.execPath, [BIN, ...args], paths.root);
      assert.equal(run.code, 2, args.join(" "));
      assert.equal(run.stderr, "usage: observe.ts <component> [--adapter <file>] [--check] [--components-dir <dir>]\n");
    }
    assert.equal(tool(process.execPath, [BIN, "lamp", "--components-dir", paths.components], paths.root).stderr, "observe: no such component: lamp\n");
    const missing = observe(paths, "--check");
    assert.deepEqual([missing.code, lines(missing.stdout)], [1, ["FAIL observed-rerun connect/observed.json is missing: there is nothing to check", "OBSERVED-RERUN fail"]]);
    writeFileSync(paths.adapter, "export default 1;\n");
    const broken = observe(paths);
    assert.equal(broken.code, 2);
  });
});
