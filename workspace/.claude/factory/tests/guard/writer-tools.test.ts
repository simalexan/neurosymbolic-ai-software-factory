// The three additions decided after the build: the writer's allowed goals and tools, the question
// put to the person before a resolution is recorded, and the tools' own lock and draft files.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { isWriterTool } from "../../src/guard/rules/writer-runs-kit-tools.ts";
import { BREAKER, GATE, MAIN, READER, WRITER, bash, outcome, withWorkspace, write, type Caller, type Fixture } from "./helpers.ts";

function each(f: Fixture, caller: Caller, expected: string, commands: readonly string[]): void {
  for (const command of commands) assert.equal(bash(f, command, caller), expected, command);
}

const ALLOW = "allow:writer-runs-kit-tools";
const BIN = "node .claude/factory/bin";

function allowed(f: Fixture): string[] {
  return [
    "make build COMPONENT=bell",
    "make evidence COMPONENT=draft",
    "make check-spec COMPONENT=bell",
    "make factory-proof-gate COMPONENT=bell",
    "make factory-proof-gate COMPONENT=bell PARANOID=1",
    "make factory-evidence-gate PARANOID=1 COMPONENT=bell",
    "  make   build   COMPONENT=bell  ",
    `${BIN}/ask.ts bell --question Q1`,
    `${BIN}/ask.ts bell --question Q1 --without once --max-states 5000`,
    `${BIN}/evidence.ts bell`,
    `${BIN}/scan.ts components/bell/Impl.lean components/bell/Proofs.lean`,
    `${BIN}/scan.ts --class written components/bell/Impl.lean`,
    `${BIN}/check-spec.ts bell`,
    `${BIN}/lakefile.ts bell --write`,
    `${BIN}/lakefile.ts bell --check`,
    `${BIN}/connect.ts table bell --check`,
    `${BIN}/connect.ts contracts bell`,
    `${BIN}/trust-list.ts bell`,
    // The writer's own scratch tree, named in full.
    `${BIN}/lakefile.ts bell --write --components-dir ${f.transient}/writer`,
  ];
}

test("factory-writer: the build, evidence and gate goals and the seven tools are allowed, letter for letter, from the workspace root", () => {
  withWorkspace((f) => {
    each(f, WRITER, ALLOW, allowed(f));
    assert.equal(outcome(f, "Bash", { command: "make build COMPONENT=bell" }, WRITER)?.reason, "The writer runs one of its own goals or tools.");
    // The same commands from another folder: `make` would read another makefile, and the path of the tool would name another file.
    for (const command of allowed(f)) assert.equal(bash(f, command, { agent: "factory-writer", cwd: f.bell }), "none", command);
    assert.equal(bash(f, "make build COMPONENT=bell", { agent: "factory-writer", cwd: null }), "none");
  });
});

test("factory-writer: nothing rides along with an allowed command, and nothing near one is allowed", () => {
  withWorkspace((f) => {
    const near = [
      // Other goals, and the allowed goals in another form.
      "make test",
      "make report COMPONENT=bell",
      "make read-back COMPONENT=bell",
      "make build",
      "make build COMPONENT=Bell",
      "make build COMPONENT=../bell",
      "make build COMPONENT=bell COMPONENT=draft",
      "make build COMPONENT=bell PARANOID=1",
      "make build COMPONENT=bell CC=evil",
      "make factory-proof-gate COMPONENT=bell PARANOID=2",
      "make -f other.mk build COMPONENT=bell",
      "make -C components/bell build COMPONENT=bell",
      "gmake build COMPONENT=bell",
      "make factory-final-gate",
      // The gate agent's goal: it runs the observed re-run in its recipe.
      "make factory-component-gates",
      // Other tools, and the allowed tools started another way.
      `${BIN}/report.ts bell --proof x.json`,
      `${BIN}/gate.ts proof bell`,
      `${BIN}/new-component.ts other`,
      `${BIN}/../bin/scan.ts components/bell/Impl.lean`,
      `node ./.claude/factory/bin/scan.ts components/bell/Impl.lean`,
      `node ${f.workspace}/.claude/factory/bin/scan.ts components/bell/Impl.lean`,
      `node --require ./x.js .claude/factory/bin/scan.ts components/bell/Impl.lean`,
      `node -e "import('./.claude/factory/bin/evidence.ts')"`,
      `tsx .claude/factory/bin/scan.ts components/bell/Impl.lean`,
      `${BIN}/scan.ts`.replace("node ", "nodejs "),
      // A components folder that is not the writer's scratch tree.
      `${BIN}/lakefile.ts bell --write --components-dir /somewhere/else`,
      `${BIN}/lakefile.ts bell --write --components-dir components`,
      `${BIN}/lakefile.ts bell --write --components-dir ${f.transient}/readback`,
      `${BIN}/lakefile.ts bell --write --components-dir ${f.transient}/writer --components-dir /somewhere/else`,
      `${BIN}/lakefile.ts bell --write --components-dir`,
      `${BIN}/lakefile.ts bell --write --components-dir ${f.transient}/../ws/.claude`,
    ];
    for (const command of near) assert.notEqual(bash(f, command, WRITER), ALLOW, command);
    each(f, WRITER, "none", near.filter((command) => !command.includes("final-gate")));

    // Something added to an allowed command: never allowed, and refused where another rule has a reason.
    const riding = [
      "make build COMPONENT=bell && rm -rf components/draft",
      "make build COMPONENT=bell; make test",
      "make build COMPONENT=bell | tee build.log",
      "make build COMPONENT=bell > /dev/null",
      "make build COMPONENT=bell &",
      "make build COMPONENT=$(whoami)",
      "make build COMPONENT=`whoami`",
      "make build COMPONENT=bell\nrm -rf components/draft",
      "FOO=1 make build COMPONENT=bell",
      "env make build COMPONENT=bell",
      "(make build COMPONENT=bell)",
      `${BIN}/scan.ts components/bell/Impl.lean > scan.log`,
      `${BIN}/scan.ts 'components/bell/Impl.lean'`,
      `${BIN}/scan.ts components/bell/*.lean`,
      `${BIN}/scan.ts ~/x.lean`,
      `${BIN}/scan.ts "$HOME/x.lean"`,
      `${BIN}/evidence.ts bell --max-states 5000 # then something else`,
    ];
    for (const command of riding) assert.notEqual(bash(f, command, WRITER), ALLOW, command);
    assert.equal(isWriterTool("make build COMPONENT=bell", f.world), true);
    for (const command of [...near, ...riding]) assert.equal(isWriterTool(command, f.world), false, command);
    // A refusal by an earlier rule stands: the allowance comes last.
    assert.equal(bash(f, "make factory-proof-gate COMPONENT=bell > makefile", WRITER), "deny:agent-shell-writes-kit");
    assert.equal(bash(f, `${BIN}/scan.ts components/bell/Spec.lean > components/bell/Spec.lean`, WRITER), "deny:shell-writes-frozen");
    assert.equal(bash(f, "make freeze COMPONENT=bell APPROVED_BY=x", WRITER), "deny:agent-freeze");
  });
});

test("the allowance is the writer's alone", () => {
  withWorkspace((f) => {
    for (const command of allowed(f)) {
      assert.equal(bash(f, command, MAIN), "none", command);
      assert.equal(bash(f, command, BREAKER), "none", command);
      assert.equal(bash(f, command, { agent: "factory-helper" }), "none", command);
      assert.equal(bash(f, command, { agent: "general-purpose" }), "none", command);
      assert.equal(bash(f, command, READER), "deny:reader-runs-nothing", command);
    }
    // The gate agent keeps its own four goals and nothing else.
    assert.equal(bash(f, "make factory-proof-gate COMPONENT=bell", GATE), "allow:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-component-gates", GATE), "allow:gate-runs-gate-goals");
    assert.equal(bash(f, "make build COMPONENT=bell", GATE), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, `${BIN}/scan.ts components/bell/Impl.lean`, GATE), "deny:gate-runs-gate-goals");
  });
});

test("main session: `read-back.ts resolve` is asked, so the person confirms the choice it records", () => {
  withWorkspace((f) => {
    const goal = `${BIN}/read-back.ts resolve bell --goal 1 --choice keep-lean --by someone`;
    const finding = `${BIN}/read-back.ts resolve bell --finding 2 --choice accepted --by someone`;
    const ASK = "ask:person-confirms-resolve";
    each(f, MAIN, ASK, [
      goal,
      finding,
      `./.claude/factory/bin/read-back.ts resolve bell --goal 1 --choice change-lean --by someone`,
      `cd ${f.workspace} && ${goal}`,
      `${goal} --components-dir ${f.workspace}/components`,
      `${goal} --components-dir components`,
      `${goal} --components-dir "$TMPDIR/fixtures"`,
      `${goal} --components-dir ${f.root}/fixtures && ${finding}`,
      // Unreadable, and both words are there.
      `eval "${goal}"`,
    ]);
    each(f, { agent: "general-purpose" }, ASK, [goal]);
    assert.equal(
      outcome(f, "Bash", { command: goal })?.reason,
      "This records a decision of the person about a reading or a finding (`read-back.ts resolve`). Confirm only if you, the person, made that choice.",
    );
    // Under bypassPermissions nobody would be asked, so it is refused, with what to do instead.
    assert.equal(bash(f, goal, { mode: "bypassPermissions" }), "deny:person-confirms-resolve");
    assert.match(outcome(f, "Bash", { command: goal }, { mode: "bypassPermissions" })?.reason ?? "", /^Ask the person to run `read-back\.ts resolve` in a terminal of their own: /);
    // The kit's own work on a folder elsewhere, named in full, is not a decision about a component here.
    each(f, MAIN, "none", [`${goal} --components-dir ${f.root}/fixtures`, `${finding} --components-dir /tmp/factory-tests/components`]);
    // The other subcommands record no decision of the person, and naming the tool does not run it.
    each(f, MAIN, "none", [
      `${BIN}/read-back.ts record bell --goal 1 --reading /tmp/r.txt --comparison same`,
      `${BIN}/read-back.ts breaker bell --finding /tmp/f.md`,
      `${BIN}/read-back.ts status bell`,
      `${BIN}/read-back.ts bundle bell`,
      "make read-back COMPONENT=bell",
      "grep -n resolve .claude/factory/bin/read-back.ts",
      "echo 'next: read-back.ts resolve bell --goal 1'",
    ]);
    // A factory agent records nothing at all: that rule is unchanged and comes with its own reason.
    each(f, WRITER, "deny:agent-records-nothing", [goal, finding, `${goal} --components-dir ${f.root}/fixtures`]);
    each(f, BREAKER, "deny:agent-records-nothing", [goal]);
  });
});

test("everyone: the lock and the drafts of freeze.ts and read-back.ts in a component folder are the tools' own files", () => {
  withWorkspace((f) => {
    const own = [".readback.lock", ".readback.json.draft", ".approval.json.draft", ".frozen.sha256.draft", ".anything.draft"];
    for (const component of [f.bell, f.draft, join(f.workspace, "components", "not-there-yet")]) {
      for (const name of own) {
        for (const caller of [MAIN, WRITER, BREAKER, { agent: "general-purpose" }]) {
          assert.equal(write(f, join(component, name), caller), "deny:record-file", `${name} by ${caller.agent ?? "main"}`);
        }
      }
    }
    assert.match(outcome(f, "Write", { file_path: join(f.draft, ".readback.lock") })?.reason ?? "", /^Do not write `components\/draft\/\.readback\.lock`: only freeze\.ts, read-back\.ts and rows\.ts write a component's records/);
    // Through the shell: refused for an agent, asked in the main session, where a stale lock is the person's to remove.
    each(f, WRITER, "deny:shell-writes-frozen", [`rm ${join(f.bell, ".readback.lock")}`, "echo x > components/draft/.readback.lock", "rm -f components/draft/.readback.json.draft", "cd components/bell && rm .readback.lock"]);
    each(f, MAIN, "ask:shell-writes-frozen", ["rm components/bell/.readback.lock", "rm -f components/draft/.approval.json.draft"]);
    // Not the tools' files: the same names outside components/, and names that only look alike.
    assert.equal(write(f, join(f.transient, "writer", ".readback.lock"), WRITER), "none");
    assert.equal(write(f, join(f.root, "elsewhere", ".readback.json.draft"), MAIN), "none");
    for (const name of ["readback.lock", "Impl.draft", ".draft", "notes.draft.md", ".readback.locked"]) assert.equal(write(f, join(f.draft, name), MAIN), "none", name);
  });
});
