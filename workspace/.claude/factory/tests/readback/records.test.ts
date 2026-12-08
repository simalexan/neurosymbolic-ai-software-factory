// The parts of a freeze that the command line cannot be made to reach on purpose: a file that
// changes while it is being checked, a record written through a link, and an approval that was
// put together by something other than a freeze.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fail, ok } from "../../src/component/result.ts";
import type { FrozenEntry } from "../../src/frozen/frozen-file.ts";
import { readApproval, renderApproval, verifyApproval, type Approval } from "../../src/readback/approval.ts";
import { NEXT_PATTERN, withNext } from "../../src/readback/direction.ts";
import { filesRefusal } from "../../src/readback/freeze.ts";
import { removeRecordFile, writeRecordFile } from "../../src/readback/write-record.ts";
import { approve, makeBell, read, readBackAll, withWorkspace, write } from "./helpers.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const ENTRIES: FrozenEntry[] = [
  { path: "Spec.lean", sha256: A },
  { path: "factory.json", sha256: D },
  { path: "goals.md", sha256: B },
  { path: "world.md", sha256: C },
];
const AGAINST = { spec: A, goals: B, world: C };

function changed(path: string): FrozenEntry[] {
  return ENTRIES.map((entry) => (entry.path === path ? { ...entry, sha256: "0".repeat(64) } : entry));
}

test("files are frozen only as they were before the checks, after them, and when the read-back looked", () => {
  assert.equal(filesRefusal(ok(ENTRIES), ok(ENTRIES), AGAINST), null);
  assert.equal(filesRefusal(ok(ENTRIES), ok(ENTRIES), null), null);
  for (const path of ["Spec.lean", "factory.json", "goals.md", "world.md"]) {
    // Planted: the file changes between the first hashing and the second.
    const during = filesRefusal(ok(ENTRIES), ok(changed(path)), AGAINST);
    assert.equal(during?.fact, "a file to be frozen changed while it was being checked", path);
    assert.equal(filesRefusal(ok(changed(path)), ok(ENTRIES), AGAINST)?.fact, "a file to be frozen changed while it was being checked", path);
  }
  // Planted: both hashings agree, and the read-back status was computed from another text.
  for (const key of ["spec", "goals", "world"] as const) {
    assert.equal(filesRefusal(ok(ENTRIES), ok(ENTRIES), { ...AGAINST, [key]: "0".repeat(64) })?.fact, "a goal file changed between the read-back check and the hashing", key);
  }
  assert.equal(filesRefusal(ok(ENTRIES.slice(1)), ok(ENTRIES.slice(1)), AGAINST)?.fact, "a goal file changed between the read-back check and the hashing");
  assert.equal(filesRefusal(fail(["Bridge.lean is missing", "world.md is missing"]), fail(["Bridge.lean is missing", "world.md is missing"]), AGAINST)?.fact, "Bridge.lean is missing (and 1 more)");
  assert.equal(filesRefusal(ok(ENTRIES), fail(["goals.md is missing"]), AGAINST)?.fact, "goals.md is missing");
  for (const refusal of [filesRefusal(ok(ENTRIES), ok(changed("goals.md")), AGAINST), filesRefusal(ok(ENTRIES), fail(["x is missing"]), null)]) {
    assert.notEqual(refusal, null);
    if (refusal !== null) assert.match(withNext(refusal.fact, refusal.next), NEXT_PATTERN);
  }
});

test("a record file is written whole, replaces the earlier text, and leaves no draft", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(writeRecordFile(dir, "readback.json", "one\n"), null);
    assert.equal(writeRecordFile(dir, "readback.json", "two\n"), null);
    assert.equal(read(dir, "readback.json"), "two\n");
    assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith(".")), []);
    // A draft left by a run that was killed does not stop the next one.
    writeFileSync(join(dir, ".readback.json.draft"), "half a rec");
    assert.equal(writeRecordFile(dir, "readback.json", "three\n"), null);
    assert.equal(read(dir, "readback.json"), "three\n");
    assert.equal(removeRecordFile(dir, "readback.json"), true);
    assert.equal(removeRecordFile(dir, "readback.json"), false);
  });
});

test("a record is never written through a link or over a folder", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    const elsewhere = join(workspace.scratch, "elsewhere.json");
    writeFileSync(elsewhere, "kept\n");
    symlinkSync(elsewhere, join(dir, "approval.json"));
    assert.equal(writeRecordFile(dir, "approval.json", "new\n"), "approval.json is not a regular file, so it was not written");
    assert.equal(read(workspace.scratch, "elsewhere.json"), "kept\n");
    // Removing the record removes the link, not what it points at.
    assert.equal(removeRecordFile(dir, "approval.json"), true);
    assert.equal(existsSync(elsewhere), true);
    assert.equal(existsSync(join(dir, "approval.json")), false);

    mkdirSync(join(dir, "frozen.sha256"));
    assert.equal(writeRecordFile(dir, "frozen.sha256", "x\n"), "frozen.sha256 is not a regular file, so it was not written");
    assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith(".")), []);
  });
});

/** Writes an approval that has the right form and checksum and was changed by `change`. */
function forgeApproval(dir: string, change: (approval: Approval) => Approval): void {
  const approval = readApproval(dir);
  assert.equal(approval.ok, true);
  if (approval.ok) write(dir, "approval.json", renderApproval(change(approval.value)));
}

test("verifyApproval reads the approval's content, not only its form", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const honest = read(dir, "approval.json");
    const reset = (): void => write(dir, "approval.json", honest);
    const firstGoal = (approval: Approval, change: (goal: Approval["goals"][number]) => Approval["goals"][number]): Approval => ({ ...approval, goals: approval.goals.map((goal, index) => (index === 0 ? change(goal) : goal)) });

    // A reading of another Spec.lean than the frozen one.
    forgeApproval(dir, (approval) => firstGoal(approval, (goal) => ({ ...goal, reading: { ...goal.reading, against: { ...goal.reading.against, spec: "0".repeat(64) } } })));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json: the reading of goal 1 was not made against the frozen Spec.lean"]);
    reset();

    // A reading that differs and that nobody chose about.
    forgeApproval(dir, (approval) => firstGoal(approval, (goal) => ({ ...goal, reading: { ...goal.reading, comparison: "narrower" } })));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json: goal 1 was neither read as same nor kept by the person with a rewritten sentence"]);
    reset();

    // keep-lean with the sentence left as it was.
    forgeApproval(dir, (approval) => firstGoal(approval, (goal) => ({ ...goal, reading: { ...goal.reading, comparison: "narrower", resolution: { choice: "keep-lean", by: "the person" } } })));
    assert.equal(verifyApproval(dir).ok, false);
    reset();

    // `same`, but compared with another sentence than the frozen one.
    forgeApproval(dir, (approval) => firstGoal(approval, (goal) => ({ ...goal, sentence: "Another sentence altogether." })));
    assert.equal(verifyApproval(dir).ok, false);
    reset();

    // A finding that was still open.
    forgeApproval(dir, (approval) => ({ ...approval, findings: [{ id: 1, goal: null, finding: "Finding: nothing has to ring.", against: approval.goals[0]?.reading.against ?? { spec: "", goals: "", world: "" }, status: "open", by: null }] }));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json: finding 1 was open at approval"]);
    reset();

    // An approval that freezes no Spec.lean.
    forgeApproval(dir, (approval) => ({ ...approval, frozen: approval.frozen.filter((entry) => entry.path !== "Spec.lean") }));
    assert.deepEqual(verifyApproval(dir).problems, ["approval.json and frozen.sha256 do not list the same files with the same hashes", "approval.json does not list Spec.lean among the frozen files"]);
    reset();
    assert.equal(verifyApproval(dir).ok, true);
  });
});

test("approval.json is read as strictly as readback.json", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    const honest = read(dir, "approval.json");
    const problemOf = (text: string): string => {
      write(dir, "approval.json", text);
      const parsed = readApproval(dir);
      return parsed.ok ? "" : (parsed.problems[0] ?? "");
    };
    assert.match(problemOf(honest.replace('"approvedBy": "the person"', '"approvedBy": "the person",\n  "approvedBy": "x"')), /^approval\.json is not strict JSON: duplicate key "approvedBy"/);
    assert.equal(problemOf(JSON.stringify(JSON.parse(honest))), "approval.json is not byte for byte what freeze.ts writes");
    assert.equal(problemOf(honest.replace('"comparison": "same"', '"comparison": "narrower"')), "approval.json: the checksum does not match the content, so something other than freeze.ts changed the file");
    assert.equal(problemOf(honest.replace('"factory": 1', '"factory": 1,\n  "note": "x"')), "approval.json: note is an unknown key");
    assert.equal(problemOf(honest.replace('"comparison": "same"', '"comparison": "fine"')), 'approval.json: goals[0].reading.comparison must be one of same, narrower, different, empty, found "fine"');
    assert.equal(problemOf(honest.replace('"path": "Spec.lean"', '"path": "../Spec.lean"')), 'approval.json: frozen[0].path is not a plain relative path, found "../Spec.lean"');
    assert.equal(problemOf(honest.replace('"goal": 1,', '"goal": 2,')), "approval.json: goals[0].reading.goal must be 1, found 2");
    assert.equal(problemOf(honest), "");
  });
});
