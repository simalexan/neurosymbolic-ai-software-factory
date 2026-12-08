// Step 5 through the command line: the happy path to a frozen component, thaw, and freezing again.
// The refusals, one by one, are in freeze-refusals.test.ts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkLayout } from "../../src/component/layout.ts";
import { readManifest } from "../../src/component/manifest.ts";
import { parseFrozen, renderFrozen, verifyFrozen } from "../../src/frozen/frozen-file.ts";
import { sha256OfFile } from "../../src/frozen/hash.ts";
import { readApproval, verifyApproval } from "../../src/readback/approval.ts";
import { approve, edit, freeze, GOAL_1, GOAL_2, makeBell, read, readBack, readBackAll, reading, SPEC_LEAN, withoutRows, withWorkspace, write } from "./helpers.ts";

const SHASUM = "/usr/bin/shasum";
const FROZEN = ["Spec.lean", "factory.json", "goals.md", "world.md"];

test("the happy path: a read-back that is clear, then a freeze the component model and shasum both accept", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    const recordBefore = read(dir, "readback.json");
    const outcome = approve(workspace);
    assert.deepEqual(outcome, {
      code: 0,
      stderr: "",
      stdout: [
        "ok manifest factory.json: 2 goals, 4 frozen paths",
        "ok sentences 2 goals and 2 assumptions agree with Spec.lean",
        "ok layout 7 files, all allowed; lakefile.toml is the generated text",
        "ok scan Spec.lean holds no banned construct",
        "ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal",
        "ok goal 2 same (compared by agent): the reading blocks nothing; only rows clear a goal",
        "ok rows goal 1: approved without rows by the person; only its reading speaks for it, and the reading only blocks",
        "ok rows goal 2: approved without rows by the person; only its reading speaks for it, and the reading only blocks",
        "ROWS clear: 0 of 2 goals clear through rows and 2 approved without rows; no row is compared with Lean",
        "ok files 4 files read and hashed, unchanged during the checks",
        "FROZEN bell: 4 files hashed into frozen.sha256, approved by the person (approval.json). A changed goal now goes back to the person.",
        "",
      ].join("\n"),
    });

    // frozen.sha256: the exact text the component model renders, and the hashes of the files as they are.
    const frozenText = read(dir, "frozen.sha256");
    const entries = FROZEN.map((path) => ({ path, sha256: sha256OfFile(join(dir, path)) }));
    assert.equal(frozenText, renderFrozen(entries));
    assert.deepEqual(parseFrozen(frozenText), { ok: true, value: entries });
    const manifest = readManifest(dir);
    assert.equal(manifest.ok, true);
    if (!manifest.ok) return;
    assert.deepEqual(verifyFrozen(dir, manifest.value), { ok: true, detail: "4 frozen files match frozen.sha256", problems: [] });

    // approval.json: who approved, the same hashes, the readings they approved from.
    const approval = readApproval(dir);
    assert.equal(approval.ok, true);
    if (!approval.ok) return;
    assert.equal(approval.value.approvedBy, "the person");
    assert.deepEqual(approval.value.frozen, entries);
    assert.deepEqual(
      approval.value.goals.map((goal) => [goal.sentence, goal.reading.goal, goal.reading.comparison, goal.reading.reading, goal.reading.against.spec]),
      [
        [GOAL_1, 1, "same", reading(1).trim(), entries[0]?.sha256],
        [GOAL_2, 2, "same", reading(2).trim(), entries[0]?.sha256],
      ],
    );
    assert.deepEqual(approval.value.rows.unrowed.map((entry) => ({ ...entry })), [
      { goal: 1, by: "the person", draft: false },
      { goal: 2, by: "the person", draft: false },
    ]);
    assert.deepEqual(verifyApproval(dir), { ok: true, detail: "approved by the person: 2 goals, 4 frozen files, no behaviour row; goals 1 and 2 approved without rows", problems: [] });

    // The freeze changed nothing else, and the folder still passes the gate's layout check.
    assert.equal(read(dir, "readback.json"), recordBefore);
    assert.equal(checkLayout(dir, manifest.value).ok, true);
    assert.deepEqual(readdirSync(dir).sort(), ["Spec.lean", "approval.json", "factory.json", "frozen.sha256", "goals.md", "lakefile.toml", "readback.json", "rows.json", "world.md"]);
    assert.equal(readBack(workspace, "status", "bell").code, 0);
  });
});

test("shasum -a 256 -c accepts the frozen.sha256 a freeze writes", { skip: !existsSync(SHASUM) }, () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const check = spawnSync(SHASUM, ["-a", "256", "-c", "frozen.sha256"], { cwd: dir, encoding: "utf8", env: { PATH: "/usr/bin:/bin", LC_ALL: "C" } });
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.deepEqual(check.stdout.split("\n").filter((line) => line !== "").sort(), FROZEN.map((path) => `${path}: OK`).sort());
    // And it notices the change the gate's frozen check is there for.
    edit(dir, "goals.md", "at most once", "at most twice");
    assert.notEqual(spawnSync(SHASUM, ["-a", "256", "-c", "frozen.sha256"], { cwd: dir, encoding: "utf8", env: { PATH: "/usr/bin:/bin", LC_ALL: "C" } }).status, 0);
  });
});

test("what a build in place leaves behind does not stand in the way of a freeze, and is not frozen", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // `lake build` in the folder writes both; neither is listed, so neither is checked, hashed or recorded.
    write(dir, "lake-manifest.json", '{"version": "1.1.0", "packages": []}\n');
    write(dir, ".lake/build/lib/lean/Spec.olean", "compiled\n");
    readBackAll(workspace);
    const outcome = approve(workspace);
    assert.equal(outcome.code, 0, outcome.stdout + outcome.stderr);
    assert.match(outcome.stdout, /^ok layout 7 files, all allowed; lakefile\.toml is the generated text$/m);
    assert.equal(read(dir, "frozen.sha256").includes("lake-manifest.json"), false);
    assert.equal(read(dir, "approval.json").includes("lake-manifest.json"), false);
    assert.equal(verifyApproval(dir).ok, true);
  });
});

test("an already frozen component is refused with a direction to thaw first", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const frozenBefore = read(dir, "frozen.sha256");
    const approvalBefore = read(dir, "approval.json");
    const again = freeze(workspace, "bell", "--approved-by", "somebody else");
    assert.deepEqual(again, {
      code: 1,
      stderr: "",
      stdout: "REFUSED frozen bell is already frozen; next: the person thaws it first, which opens the goals again: node .claude/factory/bin/freeze.ts bell --thaw --approved-by <name>\nNOT FROZEN bell (1 refusal)\n",
    });
    assert.equal(read(dir, "frozen.sha256"), frozenBefore);
    assert.equal(read(dir, "approval.json"), approvalBefore);
    // Half a freeze counts as frozen too: an approval without hashes is not a state to freeze over.
    rmSync(join(dir, "frozen.sha256"));
    assert.equal(freeze(workspace, "bell", "--approved-by", "the person").code, 1);
    assert.equal(freeze(workspace, "bell", "--thaw", "--approved-by", "the person").stdout.startsWith("THAWED bell by the person: removed approval.json. The goals are open again.\n"), true);
    assert.equal(existsSync(join(dir, "approval.json")), false);
  });
});

test("thaw removes both records and says the goals are open again; then a changed goal is read back and frozen again", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const firstFrozen = read(dir, "frozen.sha256");
    const firstApproval = read(dir, "approval.json");

    const thaw = freeze(workspace, "bell", "--thaw", "--approved-by", "the person");
    assert.deepEqual(thaw, {
      code: 0,
      stderr: "",
      stdout:
        "THAWED bell by the person: removed frozen.sha256 and approval.json. The goals are open again.\nA changed goal is read back and approved again before the next freeze, and every proof and certificate goes through the gates again.\n",
    });
    // The rows stay, as the read-back does: a thaw opens the goals and leaves the person's answers.
    assert.deepEqual(readdirSync(dir).sort(), ["Spec.lean", "factory.json", "goals.md", "lakefile.toml", "readback.json", "rows.json", "world.md"]);

    // Nothing changed: the same freeze gives the same bytes.
    assert.equal(approve(workspace).code, 0);
    assert.equal(read(dir, "frozen.sha256"), firstFrozen);
    assert.equal(read(dir, "approval.json"), firstApproval);

    // A goal changes: thaw, change the sentence and the Lean, read back, freeze.
    assert.equal(freeze(workspace, "bell", "--thaw", "--approved-by", "the person").code, 0);
    const stricter = "The bell rings at most once and only after a press.";
    edit(dir, "goals.md", GOAL_1, stricter);
    edit(dir, "Spec.lean", GOAL_1, stricter);
    edit(dir, "Spec.lean", "w.calls ≤ 1", "w.calls ≤ 1 ∧ (Call.press ∉ w.calls → h.ringsFrom h.init w.calls = 0)");
    assert.equal(approve(workspace).code, 1);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    assert.notEqual(read(dir, "frozen.sha256"), firstFrozen);
    const approval = readApproval(dir);
    assert.equal(approval.ok && approval.value.goals[0]?.sentence, stricter);
    assert.equal(verifyApproval(dir).ok, true);
  });
});

test("thaw of a component that is not frozen is refused", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    const outcome = freeze(workspace, "bell", "--thaw", "--approved-by", "the person");
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stdout, "REFUSED thaw bell is not frozen, so there is nothing to thaw; next: the person approves the goals with freeze.ts bell --approved-by <name> once the read-back is clear\n");
  });
});

test("keep-lean reaches a freeze only once the sentence was rewritten, and the approval shows both sentences", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // The writer's comment already says what the Lean says; the person's goals.md still says more.
    const earlier = "The bell never rings.";
    edit(dir, "goals.md", GOAL_2, earlier);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    assert.equal(readBack(workspace, "resolve", "bell", "--goal", "2", "--choice", "keep-lean", "--by", "the person").code, 0);
    assert.equal(approve(workspace).code, 1);
    edit(dir, "goals.md", earlier, GOAL_2);
    assert.equal(approve(workspace).code, 0);
    const approval = readApproval(dir);
    assert.equal(approval.ok, true);
    if (!approval.ok) return;
    const second = approval.value.goals[1];
    assert.deepEqual([second?.sentence, second?.reading.sentence, second?.reading.comparison, second?.reading.resolution], [GOAL_2, earlier, "narrower", { choice: "keep-lean", by: "the person" }]);
    assert.equal(verifyApproval(dir).ok, true);
  });
});

test("verifyApproval notices records that no longer tell one story", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const approval = read(dir, "approval.json");
    const frozen = read(dir, "frozen.sha256");

    write(dir, "approval.json", approval.replace('"approvedBy": "the person"', '"approvedBy": "somebody else"'));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json: the checksum does not match the content, so something other than freeze.ts changed the file"]);
    write(dir, "approval.json", approval);

    const otherHash = frozen.replace(/^[0-9a-f]{64} {2}goals\.md$/m, `${"0".repeat(64)}  goals.md`);
    assert.notEqual(otherHash, frozen);
    write(dir, "frozen.sha256", otherHash);
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json and frozen.sha256 do not list the same files with the same hashes"]);
    write(dir, "frozen.sha256", frozen);
    assert.equal(verifyApproval(dir).ok, true);

    rmSync(join(dir, "approval.json"));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json is missing: nobody approved these goals"]);
  });
});

test("both tools run as programs, from any folder, with the same answer", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace);
    const bin = (name: string): string => join(import.meta.dirname, "..", "..", "bin", name);
    const spawn = (script: string, args: readonly string[], cwd: string): { status: number | null; stdout: string; stderr: string } => {
      const child = spawnSync(process.execPath, [bin(script), ...args, "--components-dir", workspace.components], {
        cwd,
        encoding: "utf8",
        env: { PATH: "/usr/bin:/bin", FACTORY_TRANSIENT_DIR: workspace.transient, TZ: "Pacific/Kiritimati", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "3" },
      });
      return { status: child.status, stdout: child.stdout, stderr: child.stderr };
    };
    withoutRows(workspace);
    const status = spawn("read-back.ts", ["status", "bell"], workspace.scratch);
    assert.deepEqual(status, { status: 0, stdout: readBack(workspace, "status", "bell").stdout, stderr: "" });
    assert.deepEqual(spawn("read-back.ts", ["status", "bell"], workspace.components), status);
    assert.equal(spawn("read-back.ts", ["status"], workspace.scratch).status, 2);

    const frozen = spawn("freeze.ts", ["bell", "--approved-by", "the person"], workspace.scratch);
    assert.equal(frozen.status, 0, frozen.stdout + frozen.stderr);
    assert.match(frozen.stdout, /^FROZEN bell: 4 files hashed into frozen\.sha256, approved by the person/m);
    assert.equal(spawn("freeze.ts", ["bell", "--approved-by", "the person"], workspace.scratch).status, 1);
    assert.equal(spawn("freeze.ts", ["bell"], workspace.scratch).status, 2);
  });
});

test("the test component itself is what the tests say it is", () => {
  // If the fixture drifted, tests that expect one refusal would pass for the wrong reason.
  assert.equal(SPEC_LEAN.split("\n")[45], "end Spec");
});
