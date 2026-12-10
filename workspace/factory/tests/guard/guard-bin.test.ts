// The guard as Claude Code runs it: a process that gets the hook input on stdin.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parseArgs, run } from "../../bin/guard.ts";
import { BREAKER, GATE, READER, WRITER, payload, withWorkspace, type Fixture } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "guard.ts");

function spawn(f: Fixture, stdin: string, args: readonly string[] = ["--workspace", f.workspace]): { status: number | null; stdout: string; stderr: string } {
  // A different working directory, time zone and locale on purpose: the answer must not depend on them.
  const done = spawnSync(process.execPath, [BIN, ...args], { input: stdin, cwd: f.root, env: { ...f.env, PATH: process.env["PATH"] ?? "", TZ: "Pacific/Kiritimati", LC_ALL: "tr_TR.UTF-8" }, encoding: "utf8" });
  return { status: done.status, stdout: done.stdout, stderr: done.stderr };
}

/** The same hook run inside this process: what most cases use, because starting node is slow. */
function inProcess(f: Fixture, stdin: string): { status: number | null; stdout: string; stderr: string } {
  const done = run(["--workspace", f.workspace], stdin, f.env);
  return { status: done.code, stdout: done.stdout === "" ? "" : `${done.stdout}\n`, stderr: done.stderr };
}

function decisionOf(stdout: string): { decision: unknown; reason: unknown; event: unknown } {
  const parsed = JSON.parse(stdout) as { hookSpecificOutput?: Record<string, unknown> };
  assert.deepEqual(Object.keys(parsed), ["hookSpecificOutput"]);
  const output = parsed.hookSpecificOutput ?? {};
  assert.deepEqual(Object.keys(output).sort(), ["hookEventName", "permissionDecision", "permissionDecisionReason"]);
  return { decision: output["permissionDecision"], reason: output["permissionDecisionReason"], event: output["hookEventName"] };
}

test("end to end: a deny is one JSON object on stdout, exit 0, with the rule and the reason", () => {
  withWorkspace((f) => {
    const done = spawn(f, JSON.stringify(payload(f, "Edit", { file_path: join(f.bell, "Spec.lean"), old_string: "a", new_string: "b" }, WRITER)));
    assert.equal(done.status, 0);
    assert.equal(done.stderr, "");
    assert.ok(done.stdout.endsWith("}\n") && done.stdout.trim().split("\n").length === 1);
    const answer = decisionOf(done.stdout);
    assert.equal(answer.event, "PreToolUse");
    assert.equal(answer.decision, "deny");
    assert.equal(
      answer.reason,
      "factory-guard frozen-file: Do not change `components/bell/Spec.lean`: it is frozen, and a changed goal goes back to the person. Report the change you need and stop on it; the gate's hash check, not this guard, is what a verdict rests on.",
    );
    // Same input, same bytes.
    assert.equal(spawn(f, JSON.stringify(payload(f, "Edit", { file_path: join(f.bell, "Spec.lean"), old_string: "a", new_string: "b" }, WRITER))).stdout, done.stdout);
  });
});

test("allow, ask and no decision", () => {
  withWorkspace((f) => {
    const spawn = inProcess;
    const allow = spawn(f, JSON.stringify(payload(f, "Bash", { command: "make factory-proof-gate COMPONENT=bell" }, GATE)));
    assert.equal(allow.status, 0);
    assert.equal(decisionOf(allow.stdout).decision, "allow");

    const read = spawn(f, JSON.stringify(payload(f, "Read", { file_path: join(f.transient, "readback", "bell", "Spec.lean") }, READER)));
    assert.equal(decisionOf(read.stdout).decision, "allow");

    const scratch = spawn(f, JSON.stringify(payload(f, "Write", { file_path: join(f.transient, "breaker", "bell", "Findings", "A.lean"), content: "x" }, BREAKER)));
    assert.equal(decisionOf(scratch.stdout).decision, "allow");

    const ask = spawn(f, JSON.stringify(payload(f, "Bash", { command: "make freeze COMPONENT=bell APPROVED_BY=someone" })));
    assert.equal(ask.status, 0);
    assert.equal(decisionOf(ask.stdout).decision, "ask");
    assert.match(String(decisionOf(ask.stdout).reason), /^factory-guard person-confirms-freeze: This freezes the goals of a component, which approves them, or thaws them, which opens them to change\./);

    for (const silent of [
      payload(f, "Edit", { file_path: join(f.draft, "Impl.lean") }, WRITER),
      payload(f, "Bash", { command: "ls -la" }),
      payload(f, "Read", { file_path: join(f.bell, "goals.md") }),
      payload(f, "WebFetch", { url: "https://example.org" }, READER),
    ]) {
      assert.deepEqual(spawn(f, JSON.stringify(silent)), { status: 0, stdout: "", stderr: "" });
    }
  });
});

test("end to end: input that is not JSON is refused with exit 2 and a reason on stderr", () => {
  withWorkspace((f) => {
    assert.equal(spawn(f, "not json").status, 2);
    for (const stdin of ["", "not json", "{", '{"tool_name": "Edit"', "\u0000"]) {
      const done = inProcess(f, stdin);
      assert.equal(done.status, 2, JSON.stringify(stdin));
      assert.equal(done.stdout, "");
      assert.equal(done.stderr, "factory-guard: the hook input is not JSON, so this tool call is refused. Send the call again; if it is refused again, tell the person that the guard hook is not getting its input.\n");
    }
    for (const stdin of ["[]", '"Edit"', "null", "7", "{}", '{"tool_input":{"file_path":"/x"}}', '{"tool_name":7}']) {
      const done = inProcess(f, stdin);
      assert.equal(done.status, 2, stdin);
      assert.equal(done.stdout, "");
      assert.match(done.stderr, /^factory-guard: the hook input (is not a JSON object|names no tool), so this tool call is refused\./);
    }
  });
});

test("end to end: a command the token rules cannot read, for the main session and for a factory agent", () => {
  withWorkspace((f) => {
    const command = "rm `cat /tmp/list`";
    assert.deepEqual(spawn(f, JSON.stringify(payload(f, "Bash", { command }))), { status: 0, stdout: "", stderr: "" });
    const agent = spawn(f, JSON.stringify(payload(f, "Bash", { command }, WRITER)));
    assert.equal(agent.status, 0);
    const answer = decisionOf(agent.stdout);
    assert.equal(answer.decision, "deny");
    assert.equal(answer.reason, "factory-guard agent-unreadable-command: Send a command the guard can read: it uses a backtick substitution (write `$(…)`). Write plain commands joined with `&&`, with every path written out in full.");
  });
});

test("the arguments: none, or --workspace <dir>; anything else is a usage error that refuses the call", () => {
  assert.equal(parseArgs([]), undefined);
  assert.equal(parseArgs(["--workspace", "/x"]), "/x");
  for (const argv of [["--workspace"], ["--workspace", ""], ["/x"], ["--workspace", "/x", "extra"], ["--rules", "/x"]]) assert.equal(parseArgs(argv), null, argv.join(" "));
  withWorkspace((f) => {
    const done = spawn(f, "{}", ["--unknown"]);
    assert.equal(done.status, 2);
    assert.equal(done.stdout, "");
    assert.match(done.stderr, /^usage: guard\.ts \[--workspace <dir>\]/);
  });
});

test("the workspace is the one the tooling sits in, wherever the hook is started and whatever the input says", () => {
  withWorkspace((f) => {
    // No --workspace: the temp workspace's frozen file means nothing to the real workspace's guard.
    const input = JSON.stringify({ ...payload(f, "Edit", { file_path: join(f.bell, "Spec.lean") }, WRITER), cwd: f.workspace, workspace: f.workspace });
    const done = run([], input, { ...f.env, CLAUDE_PROJECT_DIR: f.workspace });
    assert.deepEqual(done, { code: 0, stdout: "", stderr: "" });
  });
});

test("a rule that throws: a factory agent is denied, anyone else gets a hook error and no decision", async () => {
  const { answerHook } = await import("../../src/guard/hook.ts");
  withWorkspace((f) => {
    const broken = { ...f.world, protectedPaths: () => { throw new Error("disk on fire"); } };
    const agent = answerHook(JSON.stringify(payload(f, "Edit", { file_path: join(f.draft, "Impl.lean") }, WRITER)), broken);
    assert.equal(agent.code, 0);
    const answer = decisionOf(agent.stdout);
    assert.equal(answer.decision, "deny");
    assert.equal(answer.reason, "factory-guard guard-failed: Stop and report this in your answer: the guard failed on this call (disk on fire). Do not try the call another way.");
    const person = answerHook(JSON.stringify(payload(f, "Edit", { file_path: join(f.draft, "Impl.lean") })), broken);
    assert.deepEqual(person, { code: 1, stdout: "", stderr: "factory-guard: the guard failed and says nothing about this call (disk on fire)\n" });
  });
});
