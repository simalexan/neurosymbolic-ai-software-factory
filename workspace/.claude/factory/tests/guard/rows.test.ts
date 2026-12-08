// The guard and the behaviour rows: rows.json is a record; the person's own word (`rows.ts answer`,
// `add`, `resolve`) is asked in the main session and refused to every factory agent; the main
// session's own steps (`generate`, `ask`, `check`) run with no prompt; and the writer runs the probe.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { isSessionRowsCommand } from "../../src/guard/rules/session-runs-rows.ts";
import { BREAKER, GATE, MAIN, READER, WRITER, bash, outcome, withWorkspace, write, type Caller } from "./helpers.ts";

const BIN = "node .claude/factory/bin";
const AGENTS: readonly Caller[] = [WRITER, BREAKER, { agent: "factory-other" }];

test("rows.json is a record: no file tool writes it, frozen or not, and a shell write is asked of the person", () => {
  withWorkspace((f) => {
    for (const dir of [f.bell, f.draft]) {
      assert.equal(write(f, join(dir, "rows.json")), "deny:record-file");
      assert.equal(write(f, join(dir, "rows.json"), WRITER), "deny:record-file");
      assert.equal(write(f, join(dir, ".rows.json.draft")), "deny:record-file");
    }
    assert.match(outcome(f, "Write", { file_path: join(f.draft, "rows.json") })?.reason ?? "", /only freeze\.ts, read-back\.ts and rows\.ts write a component's records/);
    assert.equal(bash(f, `rm ${join(f.draft, "rows.json")}`), "ask:shell-writes-frozen");
    assert.equal(bash(f, `rm ${join(f.draft, "rows.json")}`, WRITER), "deny:shell-writes-frozen");
  });
});

test("the person's word: answer, add and resolve are asked in the main session, denied under bypassPermissions, and refused to every agent", () => {
  withWorkspace((f) => {
    const person = [
      `${BIN}/rows.ts answer bell --row 1 --says allowed --by Ada`,
      `${BIN}/rows.ts answer draft --row 3 --says forbidden --by Ada --draft`,
      `${BIN}/rows.ts add draft --row "pressed; press -> ring" --by Ada`,
      `${BIN}/rows.ts resolve draft --row 2 --choice keep-lean --by Ada`,
      `${BIN}/rows.ts resolve draft --goal 2 --choice without-rows --by Ada`,
      `cd components && node ../.claude/factory/bin/rows.ts answer draft --row 1 --says allowed --by Ada`,
      `${BIN}/rows.ts answer draft --row 1 --says allowed --by Ada --components-dir components`,
    ];
    for (const command of person) {
      assert.equal(bash(f, command, MAIN), "ask:person-confirms-rows", command);
      assert.equal(bash(f, command, { mode: "bypassPermissions" }), "deny:person-confirms-rows", command);
      for (const agent of AGENTS) assert.equal(bash(f, command, agent), "deny:agent-runs-no-rows", `${agent.agent ?? ""}: ${command}`);
    }
    assert.match(outcome(f, "Bash", { command: person[0] ?? "" }, { mode: "bypassPermissions" })?.reason ?? "", /^Ask the person to run `rows\.ts` in a terminal of their own/);
    // A command the guard cannot read that names the tool and a step of the person's is asked too.
    assert.equal(bash(f, `eval "${BIN}/rows.ts answer draft --row 1 --says allowed --by Ada"`, MAIN), "ask:person-confirms-rows");
    // The kit's own tests on a folder elsewhere, named in full, are not asked.
    assert.equal(bash(f, `${BIN}/rows.ts answer bell --row 1 --says allowed --by Ada --components-dir ${join(f.root, "elsewhere")}`, MAIN), "none");
  });
});

test("the main session's steps: generate, ask and check run with no prompt, in their plain form, from the workspace root", () => {
  withWorkspace((f) => {
    const plain = [`${BIN}/rows.ts generate bell`, `${BIN}/rows.ts generate draft --bound 6 --per-goal 4 --keep`, `${BIN}/rows.ts ask draft`, `${BIN}/rows.ts check draft`, `  ${BIN}/rows.ts   check   draft  `];
    for (const command of plain) {
      assert.equal(bash(f, command, MAIN), "allow:session-runs-rows", command);
      assert.equal(isSessionRowsCommand(command), true, command);
      for (const agent of AGENTS) assert.equal(bash(f, command, agent), "deny:agent-runs-no-rows", `${agent.agent ?? ""}: ${command}`);
    }
    assert.equal(outcome(f, "Bash", { command: plain[0] ?? "" })?.reason, "The main session generates, asks or checks behaviour rows; none of the three records the person's word.");
    // Nothing rides along, and nothing near one is allowed.
    for (const command of [
      `${BIN}/rows.ts generate bell | tee out.txt`,
      `${BIN}/rows.ts generate bell && rm x`,
      `${BIN}/rows.ts generate bell --bound 9`,
      `${BIN}/rows.ts generate bell --bound 4 --bound 4`,
      `${BIN}/rows.ts generate Bell`,
      `${BIN}/rows.ts check bell --components-dir ${f.transient}`,
      `${BIN}/rows.ts check bell --verbose`,
      `${BIN}/rows.ts answer bell`,
      `node ./.claude/factory/bin/rows.ts check bell`,
    ]) {
      assert.equal(isSessionRowsCommand(command), false, command);
      assert.notEqual(bash(f, command, MAIN), "allow:session-runs-rows", command);
    }
    // From another folder the path names another file.
    assert.equal(bash(f, `${BIN}/rows.ts check bell`, { cwd: f.bell }), "none");
    // The reader and the gate agent keep their whitelists.
    assert.equal(bash(f, `${BIN}/rows.ts check bell`, READER), "deny:reader-runs-nothing");
    assert.equal(bash(f, `${BIN}/rows.ts check bell`, GATE), "deny:gate-runs-gate-goals");
  });
});

test("the writer runs the probe with no prompt, in its plain form; nobody else is given it", () => {
  withWorkspace((f) => {
    for (const command of [`${BIN}/probe.ts bell`, `${BIN}/probe.ts draft --bound 8`, `${BIN}/probe.ts draft --handler Wrong.noDedupe --keep`]) {
      assert.equal(bash(f, command, WRITER), "allow:writer-runs-kit-tools", command);
      assert.equal(bash(f, command, MAIN), "none", command);
      assert.notEqual(bash(f, command, BREAKER), "allow:writer-runs-kit-tools", command);
    }
    assert.notEqual(bash(f, `${BIN}/probe.ts bell > out.txt`, WRITER), "allow:writer-runs-kit-tools");
  });
});
