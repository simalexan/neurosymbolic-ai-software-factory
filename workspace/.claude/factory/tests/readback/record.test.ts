// `record`, `resolve` and `breaker`: what they store, and every way they refuse.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readReadBack } from "../../src/readback/record-file.ts";
import { sha256OfFile } from "../../src/frozen/hash.ts";
import { approve, assertEveryRefusalNamesWhoIsNext, assertNoComponentPath, edit, GOAL_1, GOAL_2, makeBell, read, readBack, readBackAll, reading, scratchFile, withWorkspace, write, type Workspace } from "./helpers.ts";

function record(workspace: Workspace, goal: string, text: string, comparison: string, ...more: string[]): ReturnType<typeof readBack> {
  return readBack(workspace, "record", "bell", "--goal", goal, "--reading", scratchFile(workspace, `reading-${goal}.txt`, text), "--comparison", comparison, ...more);
}

function refused(outcome: ReturnType<typeof readBack>, workspace: Workspace, pattern: RegExp): void {
  assert.equal(outcome.code, 1, outcome.stdout + outcome.stderr);
  assert.match(outcome.stdout, pattern);
  assertEveryRefusalNamesWhoIsNext(outcome);
  assertNoComponentPath(outcome, workspace);
}

test("a recorded reading holds the reading, the comparison, who proposed it, the sentence and the three hashes", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    assert.equal(record(workspace, "2", `\n${reading(2)}\n\n`, "narrower", "--by", "the comparing agent").stdout, "ok record goal 2: narrower (compared by the comparing agent)\n");
    assert.equal(record(workspace, "1", reading(1), "same").stdout, "ok record goal 1: same (compared by agent)\n");

    const stored = readReadBack(dir);
    assert.equal(stored.ok, true);
    if (!stored.ok || stored.value === null) return;
    const against = { spec: sha256OfFile(join(dir, "Spec.lean")), goals: sha256OfFile(join(dir, "goals.md")), world: sha256OfFile(join(dir, "world.md")) };
    assert.deepEqual(stored.value, {
      factory: 1,
      component: "bell",
      goals: [
        { goal: 1, sentence: GOAL_1, reading: reading(1).trim(), comparison: "same", comparedBy: "agent", against, resolution: null },
        { goal: 2, sentence: GOAL_2, reading: reading(2).trim(), comparison: "narrower", comparedBy: "the comparing agent", against, resolution: null },
      ],
      findings: [],
    });
  });
});

test("recording a goal again replaces its reading and drops the person's earlier choice", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    assert.equal(readBack(workspace, "resolve", "bell", "--goal", "2", "--choice", "keep-lean", "--by", "the person").stdout, "ok resolve goal 2: keep-lean by the person\n");
    const stored = readReadBack(dir);
    assert.deepEqual(stored.ok && stored.value?.goals[1]?.resolution, { choice: "keep-lean", by: "the person" });
    // The person may pick again.
    assert.equal(readBack(workspace, "resolve", "bell", "--goal", "2", "--choice", "change-lean", "--by", "the person").code, 0);
    assert.equal(record(workspace, "2", "Another reading of goal 2.", "different").code, 0);
    const again = readReadBack(dir);
    assert.equal(again.ok && again.value?.goals.length, 2);
    assert.equal(again.ok && again.value?.goals[1]?.reading, "Another reading of goal 2.");
    assert.equal(again.ok && again.value?.goals[1]?.resolution, null);
  });
});

test("record refuses a reading that was not made from the Lean that is there now", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // No bundle was ever written: nobody can have read it.
    refused(record(workspace, "1", reading(1), "same"), workspace, /^REFUSED record there is no reader bundle for bell, so nothing shows which Lean this reading is of; next: the main session runs the read-back again/);

    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    // The Lean changes after the reader was given its bundle.
    edit(dir, "Spec.lean", "w.calls ≤ 1", "w.calls ≤ 2");
    refused(record(workspace, "1", reading(1), "same"), workspace, /^REFUSED record the Lean of Spec\.lean changed after the reader bundle was written, so this reading is of another Lean; next: the main session runs the read-back again/);
    assert.deepEqual(readReadBack(dir), { ok: true, value: null });

    // A comment the reader never saw may change: the bundle is still what the reader read.
    edit(dir, "Spec.lean", "w.calls ≤ 2", "w.calls ≤ 1");
    edit(dir, "Spec.lean", "/-- Every feature goal. -/", "/-- Every feature goal, in order. -/");
    assert.equal(record(workspace, "1", reading(1), "same").code, 0);
    // The transient folder is wiped: the tool cannot tell what the reader read.
    rmSync(workspace.transient, { recursive: true, force: true });
    refused(record(workspace, "2", reading(2), "same"), workspace, /^REFUSED record there is no reader bundle for bell/);
  });
});

test("record refuses a goal the manifest does not list, and text a person could not check on screen", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    refused(record(workspace, "3", reading(1), "same"), workspace, /^REFUSED record factory\.json lists goals 1 to 2 and no goal 3; next: the main session /);
    // The reader's block for goal 2, filed as goal 1: a mix-up of files, caught by the block's own first line.
    refused(record(workspace, "1", reading(2), "same"), workspace, /^REFUSED record the reading file starts with "Goal 2" and was given as the reading of goal 1; next: the main session records each block of the reader's answer under its own goal$/m);
    // A reading in free form, with no such first line, is taken as it is.
    assert.equal(record(workspace, "1", "Whatever arrives, the bell rings at most one time.", "same").code, 0);
    refused(record(workspace, "1", "Guarantees:\tone ring", "same"), workspace, /^REFUSED record the reading file holds a tab, another control character or an invisible character on line 1; next: the main session /);
    refused(record(workspace, "1", "one\r\ntwo", "same"), workspace, /^REFUSED record the reading file has carriage returns/);
    refused(record(workspace, "1", "  \n\n", "same"), workspace, /^REFUSED record the reading file is empty/);
    refused(record(workspace, "1", `left${String.fromCharCode(0x202e)}right`, "same"), workspace, /invisible character on line 1/);
    refused(record(workspace, "1", "x".repeat(8001), "same"), workspace, /^REFUSED record the reading file is longer than 8000 characters/);
  });
});

test("record cannot run on a missing reading file or a malformed command line", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    const missing = readBack(workspace, "record", "bell", "--goal", "1", "--reading", join(workspace.scratch, "nowhere.txt"), "--comparison", "same");
    assert.deepEqual(missing, { code: 2, stdout: "", stderr: "read-back: the reading file does not exist\n" });
    const file = scratchFile(workspace, "r.txt", reading(1));
    for (const args of [
      ["--goal", "1", "--reading", file],
      ["--goal", "0", "--reading", file, "--comparison", "same"],
      ["--goal", "one", "--reading", file, "--comparison", "same"],
      ["--goal", "1", "--reading", file, "--comparison", "similar"],
      ["--goal", "1", "--goal", "2", "--reading", file, "--comparison", "same"],
      ["--reading", file, "--comparison", "same"],
    ]) {
      assert.equal(readBack(workspace, "record", "bell", ...args).code, 2, args.join(" "));
    }
    const badName = readBack(workspace, "record", "bell", "--goal", "1", "--reading", file, "--comparison", "same", "--by", " ");
    assert.deepEqual(badName, { code: 2, stdout: "", stderr: "read-back: the name given to --by starts or ends with a space\n" });
  });
});

test("record refuses when a goal file or the manifest cannot be used", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    write(dir, "goals.md", `1. ${GOAL_1}\n`);
    refused(record(workspace, "2", reading(2), "same"), workspace, /^REFUSED record goals\.md has no goal 2 to compare the reading with; next: the writer /);
    rmSync(join(dir, "world.md"));
    refused(record(workspace, "1", reading(1), "same"), workspace, /^REFUSED record world\.md is missing; next: the writer /);
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    edit(dir, "factory.json", '"bridge": null,', "");
    refused(record(workspace, "1", reading(1), "same"), workspace, /^REFUSED record factory\.json: bridge is missing; next: the writer repairs factory\.json/);
  });
});

test("resolve refuses when there is nothing to choose between", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    const pick = (goal: string): ReturnType<typeof readBack> => readBack(workspace, "resolve", "bell", "--goal", goal, "--choice", "keep-lean", "--by", "the person");
    refused(pick("1"), workspace, /^REFUSED resolve goal 1 has no reading, so there is nothing to choose between; next: the main session runs the read-back/);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    refused(pick("1"), workspace, /^REFUSED resolve goal 1 was compared as same, so there is no choice to record; next: the main session records goal 1 again/);
    // The sentence is rewritten after the comparison: there is no pair left to choose between.
    edit(dir, "goals.md", GOAL_2, "The bell is silent unless the button was pressed.");
    refused(pick("2"), workspace, /^REFUSED resolve goal 2 was compared with an earlier sentence, so a choice would be about a comparison that no longer stands; next: the main session compares the reading with the sentence as it is now and records goal 2 again, once the "Goal 2:" comment of Spec\.lean says that sentence \(status says who acts first\)$/m);
    edit(dir, "goals.md", "The bell is silent unless the button was pressed.", GOAL_2);
    edit(dir, "Spec.lean", "w.calls ≤ 1", "w.calls ≤ 2");
    refused(pick("2"), workspace, /^REFUSED resolve the reading of goal 2 was made against an older Spec\.lean, so a choice about it would be about another Lean; next: the main session runs the read-back again/);
  });
});

test("resolve takes one decision per call, in the person's name", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    for (const args of [
      ["--goal", "2", "--choice", "keep-lean"],
      ["--goal", "2", "--choice", "accept", "--by", "the person"],
      ["--goal", "2", "--choice", "handled", "--by", "the person"],
      ["--finding", "1", "--choice", "keep-lean", "--by", "the person"],
      ["--goal", "2", "--finding", "1", "--choice", "keep-lean", "--by", "the person"],
      ["--choice", "keep-lean", "--by", "the person"],
    ]) {
      assert.equal(readBack(workspace, "resolve", "bell", ...args).code, 2, args.join(" "));
    }
    refused(readBack(workspace, "resolve", "bell", "--finding", "1", "--choice", "accepted", "--by", "the person"), workspace, /^REFUSED resolve there is no finding 1 \(0 recorded\); next: the main session names a finding that status lists$/m);
  });
});

test("breaker stores each finding once, open, with the hashes it was made against", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    const first = scratchFile(workspace, "a.lean", "/-\nFinding: nothing has to ring.\n-/\nimport Spec\ntheorem t : ∀ h : Spec.Handler, True := fun _ => trivial\n");
    const second = scratchFile(workspace, "b.lean", "/-\nFinding: two ids collide.\n-/\nimport Spec\n");
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", first).stdout, "ok breaker finding 1 recorded; it is open until the person marks it handled or accepted\n");
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", second, "--goal", "2").stdout, "ok breaker finding 2 recorded; it is open until the person marks it handled or accepted\n");
    refused(readBack(workspace, "breaker", "bell", "--finding", first), workspace, /^REFUSED breaker this finding is already recorded as finding 1 \(open\); next: the person marks finding 1 handled or accepted/);
    assert.equal(readBack(workspace, "resolve", "bell", "--finding", "1", "--choice", "handled", "--by", "the person").code, 0);
    refused(readBack(workspace, "breaker", "bell", "--finding", first), workspace, /^REFUSED breaker this finding is already recorded as finding 1 \(handled\); next: the main session records only a finding that is not in the record yet/);
    refused(readBack(workspace, "breaker", "bell", "--finding", second, "--goal", "7"), workspace, /^REFUSED breaker factory\.json lists goals 1 to 2 and no goal 7; next: the main session /);

    const stored = readReadBack(dir);
    assert.equal(stored.ok, true);
    if (!stored.ok || stored.value === null) return;
    assert.deepEqual(
      stored.value.findings.map((finding) => [finding.id, finding.goal, finding.status, finding.by, finding.against.spec]),
      [
        [1, null, "handled", "the person", sha256OfFile(join(dir, "Spec.lean"))],
        [2, 2, "open", null, sha256OfFile(join(dir, "Spec.lean"))],
      ],
    );
    assert.equal(readBack(workspace, "breaker", "bell").code, 2);
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", join(workspace.scratch, "none.lean")).code, 2);
  });
});

test("while the goals are frozen a reading cannot be recorded or resolved; a finding still can", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const before = read(dir, "readback.json");
    refused(record(workspace, "1", reading(1), "narrower"), workspace, /^REFUSED record the goals of bell are frozen, and a reading of a frozen goal is closed; next: the person thaws the component first if a goal is to change: node \.claude\/factory\/bin\/freeze\.ts bell --thaw --approved-by <name>$/m);
    refused(readBack(workspace, "resolve", "bell", "--goal", "1", "--choice", "keep-lean", "--by", "the person"), workspace, /^REFUSED resolve the goals of bell are frozen/);
    assert.equal(read(dir, "readback.json"), before);
    // What the breaker learns later still reaches the person: it blocks the next approval.
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", scratchFile(workspace, "late.txt", "Found after the freeze.")).code, 0);
    assert.equal(readBack(workspace, "status", "bell").code, 1);
  });
});
