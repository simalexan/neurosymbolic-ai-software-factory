// debug-guard prints which rule decided a call and why.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";
import { parseArgs, payloadOf, run } from "../../bin/debug-guard.ts";
import { withWorkspace, type Fixture } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "debug-guard.ts");
const NOTE = "note         The guard is a seat belt for mistakes and shortcuts. A verdict rests on the gate's hash check, not on this answer.";

function lines(f: Fixture, ...argv: string[]): string[] {
  const done = run(["--workspace", f.workspace, ...argv], f.env);
  assert.equal(done.code, 0, done.stderr);
  assert.equal(done.stderr, "");
  assert.ok(done.stdout.endsWith("\n"));
  return done.stdout.slice(0, -1).split("\n");
}

test("a denied edit: the rules passed over, the rule that decided, the decision and the reason", () => {
  withWorkspace((f) => {
    assert.deepEqual(lines(f, "--agent", "factory-writer", "--tool", "Edit", "components/bell/Spec.lean"), [
      "tool         Edit",
      "who          factory-writer",
      "mode         default",
      "passed over  reader-runs-nothing, reader-reads-the-bundle, gate-writes-nothing, gate-runs-gate-goals",
      "decided by   frozen-file (rule 5 of 23)",
      "the rule     everyone: Edit and Write to a file listed in a component's frozen.sha256 are denied",
      "decision     deny",
      "reason       Do not change `components/bell/Spec.lean`: it is frozen, and a changed goal goes back to the person. Report the change you need and stop on it; the gate's hash check, not this guard, is what a verdict rests on.",
      NOTE,
    ]);
  });
});

test("a shell command: how it was read, what it writes, and who decided", () => {
  withWorkspace((f) => {
    assert.deepEqual(lines(f, "--agent", "factory-writer", "--tool", "Bash", "cd components/bell && sed -i '' s/a/b/ goals.md > /dev/null").slice(0, 7), [
      "tool         Bash",
      "who          factory-writer",
      "mode         default",
      "runs         cd components/bell",
      "runs         sed -i '' s/a/b/ goals.md > /dev/null",
      "writes       /dev/null (the redirection `>`)",
      "writes       goals.md (sed -i)",
    ]);
    const unread = lines(f, "--agent", "factory-breaker", "--tool", "Bash", "rm", "$FILES");
    assert.ok(unread.includes("runs         rm $FILES (computed)"));
    assert.ok(unread.includes("cannot tell  a path that rm writes to is computed by the shell"));
    assert.ok(unread.includes("decided by   agent-unreadable-command (rule 20 of 23)"));
    const backtick = lines(f, "--tool", "Bash", "echo `date`");
    assert.ok(backtick.includes("cannot read  it uses a backtick substitution (write `$(…)`)"));
    assert.deepEqual(backtick.slice(-4), [`passed over  ${RULE_IDS}`, "decided by   no rule", "decision     none (Claude Code's own permission rules apply)", NOTE]);
  });
});

const RULE_IDS =
  "reader-runs-nothing, reader-reads-the-bundle, gate-writes-nothing, gate-runs-gate-goals, frozen-file, record-file, output-file, agent-kit-files, breaker-writes-scratch, agent-unreadable-call, agent-freeze, agent-runs-production, person-confirms-freeze, person-confirms-resolve, person-confirms-rows, person-confirms-production, agent-records-nothing, agent-runs-no-rows, shell-writes-frozen, agent-unreadable-command, agent-shell-writes-kit, session-runs-rows, writer-runs-kit-tools";

test("no rule decides: the trace says so, and names who is left to decide", () => {
  withWorkspace((f) => {
    assert.deepEqual(lines(f, "--tool", "Read", "components/bell/goals.md"), ["tool         Read", "who          the main session", "mode         default", `passed over  ${RULE_IDS}`, "decided by   no rule", "decision     none (Claude Code's own permission rules apply)", NOTE]);
    const other = lines(f, "--agent", "general-purpose", "--tool", "Write", "components/draft/Impl.lean");
    assert.equal(other[1], "who          general-purpose (not a factory agent: the rules of the main session)");
  });
});

test("the mode, the folder and each tool's own argument are passed on", () => {
  withWorkspace((f) => {
    const asked = lines(f, "--tool", "Bash", "make", "freeze", "COMPONENT=bell", "APPROVED_BY=x");
    assert.ok(asked.includes("decision     ask"));
    const refused = lines(f, "--mode", "bypassPermissions", "--tool", "Bash", "make freeze COMPONENT=bell APPROVED_BY=x");
    assert.ok(refused.includes("mode         bypassPermissions") && refused.includes("decision     deny"));
    const inComponent = lines(f, "--agent", "factory-writer", "--cwd", f.bell, "--tool", "Write", "Spec.lean");
    assert.ok(inComponent.includes("decided by   frozen-file (rule 5 of 23)"));
    const reader = lines(f, "--agent", "factory-reader", "--tool", "Grep", `${f.transient}/readback`);
    assert.ok(reader.includes("decision     allow"));
    assert.deepEqual(payloadOf({ agent: null, mode: null, cwd: null, workspace: null, tool: "NotebookEdit", rest: "a.ipynb" }, "/w").tool_input, { notebook_path: "a.ipynb" });
    assert.deepEqual(payloadOf({ agent: "factory-gate", mode: "plan", cwd: null, workspace: null, tool: "Bash", rest: "ls" }, "/w"), {
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "ls" },
      cwd: "/w",
      permission_mode: "plan",
      agent_type: "factory-gate",
    });
  });
});

test("usage errors exit 2 and print nothing on stdout", () => {
  for (const argv of [[], ["--tool"], ["--tool", "Edit"], ["--tool", "Teleport", "x"], ["Edit", "x"], ["--agent", "factory-writer", "x"], ["--tool", "Edit", "--tool", "Write", "x"], ["--agent"]]) {
    assert.equal(parseArgs(argv), null, argv.join(" "));
    const done = run(argv);
    assert.equal(done.code, 2);
    assert.equal(done.stdout, "");
    assert.match(done.stderr, /^usage: debug-guard\.ts \[--agent <role>\] \[--mode <permission mode>\] \[--cwd <dir>\] \[--workspace <dir>\] --tool <Tool> <path or command>\n$/);
  }
  // After the tool's argument starts, a word that looks like an option belongs to the command.
  assert.equal(parseArgs(["--tool", "Bash", "ls", "--agent", "x"])?.rest, "ls --agent x");
});

test("end to end: the same trace through a process, twice the same bytes", () => {
  withWorkspace((f) => {
    const argv = [BIN, "--workspace", f.workspace, "--agent", "factory-gate", "--tool", "Bash", "make factory-component-gates"];
    const first = spawnSync(process.execPath, argv, { cwd: f.root, env: { ...f.env, PATH: process.env["PATH"] ?? "", TZ: "UTC" }, encoding: "utf8" });
    const second = spawnSync(process.execPath, argv, { cwd: f.workspace, env: { ...f.env, PATH: process.env["PATH"] ?? "", TZ: "Asia/Tokyo", LC_ALL: "de_DE.UTF-8" }, encoding: "utf8" });
    assert.equal(first.status, 0);
    assert.match(first.stdout, /decided by {3}gate-runs-gate-goals \(rule 4 of 23\)\n/);
    assert.match(first.stdout, /decision {5}allow\n/);
    assert.equal(first.stdout, second.stdout);
  });
});
