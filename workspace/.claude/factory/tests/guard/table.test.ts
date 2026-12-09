// Every row of the guard's table (the brief's section 13) as decisions, against a workspace with
// one frozen and one unfrozen component.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { worldAt } from "../../src/guard/world.ts";
import { BREAKER, GATE, MAIN, READER, WRITER, bash, outcome, verdict, withWorkspace, write, type Caller } from "./helpers.ts";

const OTHER_FACTORY: Caller = { agent: "factory-helper" };
const OTHER_AGENT: Caller = { agent: "general-purpose" };
const WRITE_TOOLS = ["Edit", "MultiEdit", "Write", "NotebookEdit"];

test("everyone: an Edit or Write to a path listed in a component's frozen.sha256 is denied", () => {
  withWorkspace((f) => {
    for (const file of ["Spec.lean", "factory.json", "goals.md", "world.md"]) {
      for (const tool of WRITE_TOOLS) {
        for (const caller of [MAIN, OTHER_AGENT, WRITER, BREAKER, OTHER_FACTORY]) {
          assert.equal(write(f, join(f.bell, file), caller, tool), "deny:frozen-file", `${tool} ${file} by ${caller.agent ?? "main"}`);
        }
        // The reader and the gate agent are refused every write before the frozen rule is asked.
        assert.equal(write(f, join(f.bell, file), READER, tool), "deny:reader-runs-nothing");
        assert.equal(write(f, join(f.bell, file), GATE, tool), "deny:gate-writes-nothing");
      }
    }
    const reason = outcome(f, "Edit", { file_path: join(f.bell, "Spec.lean") })?.reason ?? "";
    assert.match(reason, /`components\/bell\/Spec\.lean`/);
    assert.match(reason, /a changed goal goes back to the person/);
    assert.match(reason, /the gate's hash check, not this guard, is what a verdict rests on/);
  });
});

test("everyone: the same files of a component that is not frozen may be edited", () => {
  withWorkspace((f) => {
    for (const file of ["Spec.lean", "factory.json", "goals.md", "world.md", "Impl.lean"]) {
      assert.equal(write(f, join(f.draft, file), MAIN, "Edit"), "none", file);
      assert.equal(write(f, join(f.draft, file), WRITER, "Edit"), "none", file);
    }
    // In the frozen component, a file the freeze does not list stays writable.
    assert.equal(write(f, join(f.bell, "Impl.lean"), WRITER, "Edit"), "none");
    assert.equal(write(f, join(f.bell, "Proofs.lean"), WRITER), "none");
  });
});

test("everyone: an Edit or Write to any frozen.sha256, approval.json or readback.json is denied", () => {
  withWorkspace((f) => {
    for (const component of [f.bell, f.draft, join(f.workspace, "components", "not-there-yet")]) {
      for (const record of ["frozen.sha256", "approval.json", "readback.json"]) {
        for (const caller of [MAIN, OTHER_AGENT, WRITER, BREAKER, OTHER_FACTORY]) {
          assert.equal(write(f, join(component, record), caller), "deny:record-file", `${record} by ${caller.agent ?? "main"}`);
        }
      }
    }
    const reason = outcome(f, "Write", { file_path: join(f.draft, "readback.json") })?.reason ?? "";
    assert.match(reason, /`components\/draft\/readback\.json`/);
    assert.match(reason, /only freeze\.ts, read-back\.ts and rows\.ts write a component's records/);
    assert.match(reason, /a changed goal goes back to the person/);
    // The same file name outside components/ is not a record: the kit's tests keep fixtures.
    assert.equal(write(f, join(f.root, "elsewhere", "frozen.sha256"), MAIN), "none");
  });
});

test("every factory agent: an Edit or Write under .claude/ is denied; the main session is not bound", () => {
  withWorkspace((f) => {
    for (const path of [".claude/settings.local.json", ".claude/factory/bin/guard.ts", ".claude/agents/factory-writer.md", ".claude/new-file"]) {
      for (const caller of [WRITER, BREAKER, OTHER_FACTORY]) {
        assert.equal(write(f, join(f.workspace, path), caller), "deny:agent-kit-files", `${path} by ${caller.agent}`);
      }
      assert.equal(write(f, join(f.workspace, path), MAIN), "none");
      assert.equal(write(f, join(f.workspace, path), OTHER_AGENT), "none");
    }
    assert.match(outcome(f, "Write", { file_path: join(f.workspace, ".claude/x") }, WRITER)?.reason ?? "", /^Write nothing in the workspace outside `components\/`: the makefile, the settings and the tooling under `\.claude\/` are not yours to change\./);
  });
});

test("every factory agent: the rest of the workspace outside components/, the reader's bundle and any other .claude folder are closed too", () => {
  withWorkspace((f) => {
    // The gate goals are run through the makefile: an agent that could edit it could print its own verdict.
    for (const path of ["makefile", "package.json", "tsconfig.json", "lean-toolchain", "CLAUDE.md", "notes.md", "node_modules/typescript/lib/tsc.js"]) {
      assert.equal(write(f, join(f.workspace, path), WRITER), "deny:agent-kit-files", path);
      assert.equal(write(f, join(f.workspace, path), OTHER_FACTORY), "deny:agent-kit-files", path);
      assert.equal(write(f, join(f.workspace, path), MAIN), "none", path);
    }
    // Only read-back.ts fills the reader's bundle.
    assert.equal(write(f, join(f.transient, "readback", "bell", "Spec.lean"), WRITER), "deny:agent-kit-files");
    assert.match(outcome(f, "Write", { file_path: join(f.transient, "readback", "bell", "Spec.lean") }, WRITER)?.reason ?? "", /^Write nothing under `.*\/readback\/`: only read-back\.ts writes the reader's bundle\./);
    // The user's own settings and hooks.
    assert.equal(write(f, join(f.root, "home", ".claude", "settings.json"), WRITER), "deny:agent-kit-files");
    assert.match(outcome(f, "Write", { file_path: join(f.root, "home", ".claude", "settings.json") }, WRITER)?.reason ?? "", /^Write nothing under a `\.claude\/` folder/);
    // A transient directory set inside the workspace is still the agents' own; the reader's bundle in it is not.
    const inside = { ...f, world: worldAt(f.workspace, { ...f.env, FACTORY_TRANSIENT_DIR: join(f.workspace, "scratch") }) };
    assert.equal(write(inside, join(f.workspace, "scratch", "writer", "bell", "Impl.lean"), WRITER), "none");
    assert.equal(write(inside, join(f.workspace, "scratch", "breaker", "bell", "Findings", "A.lean"), BREAKER), "allow:breaker-writes-scratch");
    assert.equal(write(inside, join(f.workspace, "scratch", "readback", "bell", "Spec.lean"), WRITER), "deny:agent-kit-files");
    assert.equal(write(inside, join(f.workspace, "scratch-notes.md"), WRITER), "deny:agent-kit-files");
    assert.equal(bash(inside, "echo x > scratch/writer/bell/notes.txt", WRITER), "none");
    // What is the writer's own: its component, new files in it, and the transient directory.
    for (const path of [join(f.draft, "Impl.lean"), join(f.draft, "tools", "model.ts"), join(f.workspace, "components", "new-one", "Spec.lean"), join(f.transient, "writer", "bell", "Scratch.lean"), join(f.root, "elsewhere", "notes.md")]) {
      assert.equal(write(f, path, WRITER), "none", path);
    }
  });
});

test("every factory agent: make freeze and freeze.ts are denied", () => {
  withWorkspace((f) => {
    const commands = [
      "make freeze COMPONENT=bell APPROVED_BY=someone",
      "node .claude/factory/bin/freeze.ts bell --approved-by someone",
      "node .claude/factory/bin/freeze.ts bell --thaw --approved-by someone",
      "cd components && node ../.claude/factory/bin/freeze.ts bell --approved-by someone",
    ];
    for (const command of commands) {
      for (const caller of [WRITER, BREAKER, OTHER_FACTORY]) assert.equal(bash(f, command, caller), "deny:agent-freeze", `${command} by ${caller.agent}`);
      assert.equal(bash(f, command, READER), "deny:reader-runs-nothing");
      assert.equal(bash(f, command, GATE), "deny:gate-runs-gate-goals");
    }
    assert.match(outcome(f, "Bash", { command: commands[0] }, WRITER)?.reason ?? "", /^Do not run the freeze: approving the goals is the person's step\./);
  });
});

test("factory-reader: Read, Grep and Glob only inside <transient>/readback/", () => {
  withWorkspace((f) => {
    const bundle = join(f.transient, "readback", "bell", "Spec.lean");
    assert.equal(verdict(f, "Read", { file_path: bundle }, READER), "allow:reader-reads-the-bundle");
    assert.equal(verdict(f, "Grep", { pattern: "Goal", path: join(f.transient, "readback") }, READER), "allow:reader-reads-the-bundle");
    assert.equal(verdict(f, "Glob", { pattern: "**/*.lean", path: join(f.transient, "readback", "bell") }, READER), "allow:reader-reads-the-bundle");

    const outside = [join(f.bell, "goals.md"), join(f.bell, "world.md"), join(f.bell, "Spec.lean"), join(f.draft, "goals.md"), join(f.transient, "breaker", "bell", "Spec.lean"), join(f.workspace, "CLAUDE.md"), f.transient];
    for (const path of outside) {
      assert.equal(verdict(f, "Read", { file_path: path }, READER), "deny:reader-reads-the-bundle", path);
      assert.equal(verdict(f, "Grep", { pattern: "x", path }, READER), "deny:reader-reads-the-bundle", path);
      assert.equal(verdict(f, "Glob", { pattern: "*", path }, READER), "deny:reader-reads-the-bundle", path);
    }
    // No path at all searches the working directory, which is the workspace.
    assert.equal(verdict(f, "Grep", { pattern: "Goal" }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Glob", { pattern: "**/goals.md" }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Read", {}, READER), "deny:reader-reads-the-bundle");
    // Nobody else is bound by the reader's rule.
    assert.equal(verdict(f, "Read", { file_path: join(f.bell, "goals.md") }, WRITER), "none");
    assert.equal(verdict(f, "Read", { file_path: join(f.bell, "goals.md") }, MAIN), "none");
    assert.match(outcome(f, "Read", { file_path: join(f.bell, "goals.md") }, READER)?.reason ?? "", /^Read only the bundle under `.*\/readback\/`/);
  });
});

test("factory-reader: every Bash, Edit and Write is denied, also inside the bundle folder", () => {
  withWorkspace((f) => {
    for (const command of ["ls", "cat components/bell/goals.md", "make factory-proof-gate COMPONENT=bell", "true"]) {
      assert.equal(bash(f, command, READER), "deny:reader-runs-nothing", command);
    }
    for (const tool of WRITE_TOOLS) {
      assert.equal(write(f, join(f.transient, "readback", "bell", "notes.md"), READER, tool), "deny:reader-runs-nothing");
      assert.equal(write(f, join(f.draft, "Impl.lean"), READER, tool), "deny:reader-runs-nothing");
    }
  });
});

test("factory-gate: Bash only for the three gate goals and the component gates, run from the workspace root", () => {
  withWorkspace((f) => {
    const allowed = [
      "make factory-proof-gate COMPONENT=bell",
      "make factory-evidence-gate COMPONENT=bell",
      "make factory-proof-gate COMPONENT=bell PARANOID=1",
      "make factory-evidence-gate PARANOID=1 COMPONENT=my-component-2",
      "make factory-component-gates",
      "  make factory-component-gates  ",
    ];
    for (const command of allowed) assert.equal(bash(f, command, GATE), "allow:gate-runs-gate-goals", command);

    const refused = [
      "make factory-proof-gate",
      "make factory-proof-gate COMPONENT=bell COMPONENT=draft",
      "make factory-proof-gate COMPONENT=../bell",
      "make factory-proof-gate COMPONENT=bell PARANOID=0",
      "make factory-proof-gate COMPONENT=bell VERBOSE=1",
      "make factory-proof-gate COMPONENT=bell | tee /tmp/out",
      "make factory-proof-gate COMPONENT=bell > /tmp/out",
      "make factory-proof-gate COMPONENT=bell && make freeze COMPONENT=bell",
      "make factory-proof-gate COMPONENT=bell; true",
      "make factory-proof-gate COMPONENT=bell\nrm -rf components",
      "make -f /tmp/other.mk factory-component-gates",
      "make factory-component-gates COMPONENT=bell",
      "make factory-component-gates PARANOID=1",
      "make factory-component-gates | tail -3",
      "make factory-component-gates && make factory-final-gate",
      "make factory-component-gate",
      "make factory-final-gate",
      "  make factory-final-gate  ",
      "make factory-final-gate COMPONENT=bell",
      "make test",
      "make test-lean",
      "make evidence COMPONENT=bell",
      "make",
      "ls",
      "node .claude/factory/bin/gate.ts proof bell",
      "cd components/bell && make factory-component-gates",
      "",
    ];
    for (const command of refused) assert.equal(bash(f, command, GATE), "deny:gate-runs-gate-goals", JSON.stringify(command));
    // `make` reads the makefile of the folder it is run in.
    assert.equal(bash(f, "make factory-component-gates", { ...GATE, cwd: f.root }), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-component-gates", { ...GATE, cwd: f.bell }), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-component-gates", { ...GATE, cwd: join(f.workspace, ".claude") }), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-component-gates", { ...GATE, cwd: null }), "deny:gate-runs-gate-goals");
    // The writer has an allowance of its own for the two component gates, never for the component
    // gates or the final gate, which run the observed re-run in their recipes; no other rule allows
    // either of them to anyone.
    assert.equal(bash(f, "make factory-proof-gate COMPONENT=bell", WRITER), "allow:writer-runs-kit-tools");
    for (const command of ["make factory-component-gates", "make factory-final-gate"]) {
      for (const caller of [WRITER, BREAKER, OTHER_FACTORY, OTHER_AGENT, MAIN]) assert.equal(bash(f, command, caller), "none", `${command} ${JSON.stringify(caller)}`);
      assert.equal(bash(f, command, READER), "deny:reader-runs-nothing", command);
    }
    assert.equal(bash(f, "make factory-proof-gate COMPONENT=bell", BREAKER), "none");
    assert.equal(bash(f, "make factory-proof-gate COMPONENT=bell", MAIN), "none");
  });
});

test("factory-gate: denied the final gate, which runs past an agent's ten minutes, and allowed the component gates in its place", () => {
  withWorkspace((f) => {
    assert.equal(bash(f, "make factory-final-gate", GATE), "deny:gate-runs-gate-goals");
    assert.equal(bash(f, "make factory-component-gates", GATE), "allow:gate-runs-gate-goals");
    const reason = outcome(f, "Bash", { command: "make factory-final-gate" }, GATE)?.reason ?? "";
    assert.match(reason, /`make factory-component-gates`/);
    assert.match(reason, /the final gate is for CI and the person/);
    assert.doesNotMatch(reason, /`make factory-final-gate`/);
  });
});

test("factory-gate: every Edit and Write is denied; reading is left alone", () => {
  withWorkspace((f) => {
    for (const tool of WRITE_TOOLS) {
      assert.equal(write(f, join(f.draft, "Impl.lean"), GATE, tool), "deny:gate-writes-nothing");
      assert.equal(write(f, join(f.transient, "gate", "verdict.json"), GATE, tool), "deny:gate-writes-nothing");
    }
    assert.equal(verdict(f, "Read", { file_path: join(f.transient, "gate", "verdict.json") }, GATE), "none");
  });
});

test("factory-breaker: Edit and Write only inside <transient>/breaker/", () => {
  withWorkspace((f) => {
    assert.equal(write(f, join(f.transient, "breaker", "bell", "Findings", "DoNothing.lean"), BREAKER), "allow:breaker-writes-scratch");
    assert.equal(write(f, join(f.transient, "breaker", "bell", "lakefile.toml"), BREAKER, "Edit"), "allow:breaker-writes-scratch");
    for (const path of [join(f.draft, "Spec.lean"), join(f.draft, "Findings.lean"), join(f.transient, "writer", "bell", "Impl.lean"), join(f.transient, "breaker.lean"), join(f.root, "elsewhere.lean")]) {
      assert.equal(write(f, path, BREAKER), "deny:breaker-writes-scratch", path);
    }
    assert.equal(write(f, join(f.bell, "Spec.lean"), BREAKER), "deny:frozen-file");
    assert.equal(verdict(f, "Write", {}, BREAKER), "deny:breaker-writes-scratch");
    // The writer is not held to the breaker's folder.
    assert.equal(write(f, join(f.transient, "writer", "bell", "Impl.lean"), WRITER), "none");
  });
});

test("factory-writer: a shell command that writes to a frozen path is denied", () => {
  withWorkspace((f) => {
    const spec = "components/bell/Spec.lean";
    const writes = [
      `echo 'def x := 1' > ${spec}`,
      `echo 'def x := 1' >> ${spec}`,
      `printf x >| ${spec}`,
      `sed -i '' 's/Goal1/Goal2/' ${spec}`,
      `sed -i.bak -e 's/a/b/' ${spec}`,
      `echo x | tee ${spec}`,
      `echo x | tee -a /tmp/copy ${spec}`,
      `mv ${spec} /tmp/Spec.lean`,
      `mv /tmp/Spec.lean ${spec}`,
      `mv /tmp/Spec.lean components/bell/`,
      `cp /tmp/Spec.lean ${spec}`,
      `cp /tmp/Spec.lean components/bell/`,
      `cp -f /tmp/new/goals.md /tmp/new/world.md components/bell`,
      `rm ${spec}`,
      `rm -f components/bell/goals.md`,
      `rm -rf components/bell`,
      `git checkout -- ${spec}`,
      `git checkout HEAD~1 -- ${spec}`,
      `git restore ${spec}`,
      `git restore --source=HEAD~2 components/bell`,
    ];
    for (const command of writes) assert.equal(bash(f, command, WRITER), "deny:shell-writes-frozen", command);

    // The same commands on the component that is not frozen, and reads of the frozen one, pass.
    for (const command of writes) assert.equal(bash(f, command.replaceAll("components/bell", "components/draft"), WRITER), "none", command);
    const reads = [`cat ${spec}`, `cp ${spec} /tmp/lean-factory/writer/bell/Spec.lean`, `grep -n Goal ${spec}`, `shasum -a 256 ${spec}`, `sed -n '1,20p' ${spec}`, `node .claude/factory/bin/report.ts bell --proof ${spec}`, `diff ${spec} /tmp/Spec.lean`, `git diff -- ${spec}`, `git log --oneline ${spec}`];
    for (const command of reads) assert.equal(bash(f, command, WRITER), "none", command);
    // The scan of a frozen file reads it too; that tool is one the writer is allowed outright.
    assert.equal(bash(f, `node .claude/factory/bin/scan.ts ${spec}`, WRITER), "allow:writer-runs-kit-tools");

    const reason = outcome(f, "Bash", { command: `rm ${spec}` }, WRITER)?.reason ?? "";
    assert.match(reason, /^Do not change `components\/bell\/Spec\.lean` through the shell: it is frozen, and a changed goal goes back to the person\./);
  });
});

test("main session: make freeze and freeze.ts are asked, so the person confirms", () => {
  withWorkspace((f) => {
    const commands = [
      "make freeze COMPONENT=bell APPROVED_BY=someone",
      "node .claude/factory/bin/freeze.ts bell --approved-by someone",
      "node .claude/factory/bin/freeze.ts bell --thaw --approved-by someone",
      "make check-spec COMPONENT=bell && make freeze COMPONENT=bell APPROVED_BY=someone",
    ];
    for (const command of commands) {
      assert.equal(bash(f, command, MAIN), "ask:person-confirms-freeze", command);
      assert.equal(bash(f, command, OTHER_AGENT), "ask:person-confirms-freeze", command);
      for (const mode of ["acceptEdits", "plan", "auto", "dontAsk"]) assert.equal(bash(f, command, { mode }), "ask:person-confirms-freeze", mode);
      // Where no prompt is shown, nobody can confirm: the step is refused.
      assert.equal(bash(f, command, { mode: "bypassPermissions" }), "deny:person-confirms-freeze", command);
    }
    for (const command of ["make factory-proof-gate COMPONENT=bell", "make check-spec COMPONENT=bell", "echo make freeze COMPONENT=bell", "node .claude/factory/bin/run-tests.ts .claude/factory tests/readback", "cat .claude/factory/bin/freeze.ts", "make kit-freeze"]) {
      assert.equal(bash(f, command, MAIN), "none", command);
    }
  });
});
