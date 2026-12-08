// The guard's rules for the observed step: connect/observed.json is written by observe.ts alone and
// Observed.lean by `connect.ts observed` alone; the harness, which runs production's own code, is
// refused to every factory agent and asked of the person; the connect gate, which runs none, is the
// writer's and the gate agent's like the other two gates.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { BREAKER, GATE, MAIN, READER, WRITER, bash, withWorkspace, write, type Caller } from "./helpers.ts";

const BIN = "node .claude/factory/bin";
const UNASKED: Caller = { mode: "bypassPermissions" };
const OTHER: Caller = { agent: "factory-helper" };

test("connect/observed.json and Observed.lean are written by their tools only: every file tool is refused, to everyone, frozen component or not", () => {
  withWorkspace((f) => {
    for (const dir of [f.bell, f.draft]) {
      for (const file of [join(dir, "connect", "observed.json"), join(dir, "Observed.lean")]) {
        for (const caller of [MAIN, UNASKED, WRITER, BREAKER, OTHER]) {
          for (const tool of ["Write", "Edit", "MultiEdit"]) assert.equal(write(f, file, caller, tool), "deny:output-file", `${tool} ${file} ${JSON.stringify(caller)}`);
        }
        // The two roles on a whitelist are refused by their own first rule.
        assert.equal(write(f, file, GATE), "deny:gate-writes-nothing");
        assert.equal(write(f, file, READER), "deny:reader-runs-nothing");
      }
      // The writer's own files of the observed step stay the writer's.
      assert.equal(write(f, join(dir, "ObservedProofs.lean"), WRITER), "none");
      assert.equal(write(f, join(dir, "connect", "production", "alpha.ts"), WRITER), "none");
    }
    // connect/alpha.sha256 is a written file until a freeze lists it; then it is frozen like the goals.
    assert.equal(write(f, join(f.draft, "connect", "alpha.sha256"), WRITER), "none");
  });
});

test("a shell command that writes a tool output: denied to an agent, asked of the person", () => {
  withWorkspace((f) => {
    for (const command of [`echo x > ${join(f.bell, "connect", "observed.json")}`, `cp /tmp/x ${join(f.draft, "Observed.lean")}`, "rm components/bell/Observed.lean"]) {
      assert.equal(bash(f, command, WRITER), "deny:shell-writes-frozen", command);
      assert.equal(bash(f, command, BREAKER), "deny:shell-writes-frozen", command);
      assert.equal(bash(f, command, MAIN), "ask:shell-writes-frozen", command);
      assert.equal(bash(f, command, UNASKED), "deny:shell-writes-frozen", command);
    }
  });
});

test("the production harness: refused to every factory agent, asked of the person, refused in a session that skips prompts", () => {
  withWorkspace((f) => {
    const harness = [
      `${BIN}/observe.ts bell`,
      `${BIN}/observe.ts bell --check`,
      `${BIN}/observe.ts bell --adapter /elsewhere/prod/alpha.ts`,
      `${BIN}/observe.ts draft --components-dir ${join(f.root, "elsewhere")}`,
      "make observed-rerun COMPONENT=bell",
      "timeout 60 make observed-rerun COMPONENT=bell",
      `sh -c '${BIN}/observe.ts bell'`,
      `node -e 'import("./.claude/factory/bin/observe.ts")'`,
      `cd ${f.workspace} && ${BIN}/observe.ts bell`,
    ];
    for (const command of harness) {
      for (const caller of [WRITER, BREAKER, OTHER]) assert.equal(bash(f, command, caller), "deny:agent-runs-production", `${command} ${JSON.stringify(caller)}`);
      assert.equal(bash(f, command, GATE), "deny:gate-runs-gate-goals", command);
      assert.equal(bash(f, command, READER), "deny:reader-runs-nothing", command);
      assert.equal(bash(f, command, MAIN), "ask:person-confirms-production", command);
      assert.equal(bash(f, command, UNASKED), "deny:person-confirms-production", command);
    }
    // A command the guard cannot read is refused to an agent and asked of the person when it names the harness.
    assert.equal(bash(f, "eval \"$(echo node .claude/factory/bin/observe.ts bell)\"", WRITER), "deny:agent-runs-production");
    assert.equal(bash(f, "eval \"$(echo make observed-rerun COMPONENT=bell)\"", MAIN), "ask:person-confirms-production");
    // Look-alikes are not the harness.
    for (const command of [`${BIN}/connect.ts observed bell`, "cat .claude/factory/bin/observe.test.ts", "grep observed-reruns makefile"]) {
      assert.notEqual(bash(f, command, MAIN), "ask:person-confirms-production", command);
    }
  });
});

test("the connect gate and `connect.ts observed` run no production code: the writer runs them, the gate agent runs the gate", () => {
  withWorkspace((f) => {
    for (const command of ["make factory-connect-gate COMPONENT=bell", "make factory-connect-gate COMPONENT=bell PARANOID=1", `${BIN}/connect.ts observed bell`, `${BIN}/connect.ts observed bell --check`]) {
      assert.equal(bash(f, command, WRITER), "allow:writer-runs-kit-tools", command);
    }
    assert.equal(bash(f, "make factory-connect-gate COMPONENT=bell", GATE), "allow:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-connect-gate COMPONENT=bell PARANOID=1", GATE), "allow:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-connect-gate COMPONENT=bell | tail -3", GATE), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make observed-rerun COMPONENT=bell", GATE), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-connect-gate COMPONENT=bell", MAIN), "none");
  });
});
