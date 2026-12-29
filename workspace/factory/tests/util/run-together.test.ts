import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runToolsTogether, type ToolCall } from "../../src/util/run-together.ts";
import { runTool } from "../../src/util/run-tool.ts";

const cwd = tmpdir();
const shell = (script: string): ToolCall => ({ command: "/bin/sh", args: ["-c", script], opts: { cwd, timeoutMs: 30_000 } });
const node = (script: string, timeoutMs = 30_000, maxBufferBytes?: number): ToolCall => ({
  command: process.execPath,
  args: ["-e", script],
  opts: { cwd, timeoutMs, ...(maxBufferBytes === undefined ? {} : { maxBufferBytes }) },
});

test("results come in the order of the calls when the first call is the slowest", () => {
  const results = runToolsTogether([shell("sleep 0.5; echo first"), shell("echo second"), shell("echo third >&2; exit 2")], 3);
  assert.deepEqual(results, [
    { kind: "exited", status: 0, stdout: "first\n", stderr: "" },
    { kind: "exited", status: 0, stdout: "second\n", stderr: "" },
    { kind: "exited", status: 2, stdout: "", stderr: "third\n" },
  ]);
});

/** Runs `body` with a fresh folder that the calls of one test meet in. */
function inFolder(body: (dir: string) => void): void {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "together-")));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test("two calls run at the same time: each ends well only once it has seen the other", () => {
  // No clock: run one after another, the first would wait for a file nobody writes, and exit 1.
  const meet = (own: string, other: string, tries: number): string => `: > ${own}; i=0; while [ ! -e ${other} ]; do i=$((i+1)); [ $i -gt ${tries} ] && exit 1; sleep 0.05; done`;
  const both = (dir: string, tries: number): ToolCall[] => [["a", "b"], ["b", "a"]].map(([own = "", other = ""]) => ({ command: "/bin/sh", args: ["-c", meet(own, other, tries)], opts: { cwd: dir, timeoutMs: 60_000 } }));
  inFolder((dir) => assert.deepEqual(runToolsTogether(both(dir, 400), 2).map((r) => (r.kind === "exited" ? r.status : r.kind)), [0, 0]));
  // Planted: one at a time, the same calls do not meet.
  inFolder((dir) => assert.equal(runToolsTogether(both(dir, 5), 1).some((r) => r.kind === "exited" && r.status === 1), true));
});

test("never more than atOnce calls run at a time, and no call gives no result", () => {
  // Each call counts the calls that are running with it, itself included.
  const counting = ": > $$.on; ls | grep -c '[.]on$'; sleep 0.2; rm $$.on";
  for (const atOnce of [1, 2, 3]) {
    inFolder((dir) => {
      const calls = Array.from({ length: 7 }, (): ToolCall => ({ command: "/bin/sh", args: ["-c", counting], opts: { cwd: dir, timeoutMs: 60_000 } }));
      const counts = runToolsTogether(calls, atOnce).map((r) => (r.kind === "exited" ? Number(r.stdout) : Number.NaN));
      assert.equal(counts.length, 7);
      assert.equal(counts.every((n) => n >= 1 && n <= atOnce), true, `at most ${atOnce} at once, counted ${counts.join(" ")}`);
    });
  }
  assert.deepEqual(runToolsTogether([], 4), []);
});

test("every kind of ending is the same value here as from runTool", () => {
  const calls: ToolCall[] = [
    node("setTimeout(() => {}, 10000)", 300),
    { command: "no-such-binary-xyz", args: [], opts: { cwd, timeoutMs: 1000 } },
    { command: "lean", args: [], opts: { cwd: join(cwd, "does-not-exist-xyz"), timeoutMs: 1000 } },
    node("process.kill(process.pid, 'SIGTERM')"),
    node("process.stdout.write('y'.repeat(100000))", 30_000, 1000),
    node("process.exit(3)"),
    // What was printed before the time ran out is kept.
    { command: "/bin/sh", args: ["-c", "echo begun; exec sleep 60"], opts: { cwd, timeoutMs: 2000 } },
    // A grandchild that outlives the kill holds the pipes open; nobody waits for it.
    { command: "/bin/sh", args: ["-c", "sleep 60 & sleep 60"], opts: { cwd, timeoutMs: 500 } },
    // The cap counts both streams together.
    { command: "/bin/sh", args: ["-c", "head -c 600 /dev/zero; head -c 600 /dev/zero >&2"], opts: { cwd, timeoutMs: 30_000, maxBufferBytes: 1000 } },
    // No environment given: the default one, not an empty one.
    { command: "/bin/sh", args: ["-c", "echo $HOME $PATH $LANG $LC_ALL $TZ"], opts: { cwd, timeoutMs: 30_000 } },
  ];
  const together = runToolsTogether(calls, 4);
  assert.deepEqual(together.map((r) => r.kind), ["timeout", "spawn-error", "spawn-error", "signal", "spawn-error", "exited", "timeout", "timeout", "spawn-error", "exited"]);
  assert.deepEqual(together[6], { kind: "timeout", stdout: "begun\n", stderr: "" });
  assert.deepEqual(together, calls.map((call) => runTool(call.command, call.args, call.opts)));
});

test("a child sees only the environment it was given", () => {
  process.env["RECON_MARKER"] = "leaks";
  try {
    const call: ToolCall = { command: process.execPath, args: ["-p", "JSON.stringify(Object.keys(process.env).sort())"], opts: { cwd, timeoutMs: 30_000, env: { ONLY: "this" } } };
    for (const result of runToolsTogether([call, call], 2)) {
      assert.equal(result.kind, "exited");
      if (result.kind !== "exited") return;
      const seen = JSON.parse(result.stdout) as string[];
      // macOS adds __CF_USER_TEXT_ENCODING to every process.
      assert.deepEqual(seen.filter((k) => k !== "__CF_USER_TEXT_ENCODING"), ["ONLY"]);
    }
  } finally {
    delete process.env["RECON_MARKER"];
  }
});

test("planted: a helper that cannot do its work gives HELPER_FAILED for every call, never an exit 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "helper-"));
  const yes = JSON.stringify({ kind: "exited", status: 0, stdout: "", stderr: "" });
  const printing = (text: string): string => `process.stdout.write(${JSON.stringify(text)});`;
  const broken: Record<string, string> = {
    "dies.mjs": "process.kill(process.pid, 'SIGKILL');",
    "silent.mjs": "",
    "no-json.mjs": printing("not json"),
    "too-few.mjs": printing(`[${yes}]`),
    "no-results.mjs": printing("[{},{}]"),
    "fails-after-yes.mjs": `${printing(`[${yes},${yes}]`)} process.exitCode = 1;`,
  };
  const failed = { kind: "spawn-error", code: "HELPER_FAILED" };
  try {
    for (const [name, script] of Object.entries(broken)) writeFileSync(join(dir, name), script);
    for (const name of [...Object.keys(broken), "missing.mjs"]) {
      assert.deepEqual(runToolsTogether([shell("exit 0"), shell("exit 0")], 2, join(dir, name)), [failed, failed], name);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
