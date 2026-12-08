// Every way a freeze refuses, one condition at a time. Each test ends on the refusal that is
// printed, on who it says acts next, and on the fact that nothing was written.
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readApproval } from "../../src/readback/approval.ts";
import { approve, assertFreezeRefused, edit, freeze, makeBell, manifestJson, PROMISE_2, read, readBack, readBackAll, scratchFile, withWorkspace, write, writeGeneratedLakefile } from "./helpers.ts";

test("refused: no goal has been read back", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assertFreezeRefused(approve(workspace), dir, [/^BLOCKED goal 1 has no reading; next: the main session /, /^BLOCKED goal 2 has no reading; next: the main session /]);
  });
});

test("refused: a reading was recorded, then Spec.lean was edited", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    edit(dir, "Spec.lean", "w.calls ≤ 1", "w.calls ≤ 2");
    assertFreezeRefused(approve(workspace), dir, [/^BLOCKED goal 1 was read against an older Spec\.lean; next: the main session runs the read-back again/, /^BLOCKED goal 2 was read against an older Spec\.lean; next: the main session /]);
    // Reading the changed Lean back clears it.
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
  });
});

test("refused: a reading differs and the person has not picked, or picked a change that is still to come", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    assertFreezeRefused(approve(workspace), dir, [/^BLOCKED goal 2 reads narrower than its sentence and no choice is recorded; next: the person picks /]);
    for (const [choice, who] of [
      ["keep-lean", "person"],
      ["change-lean", "writer"],
      ["change-sentence", "person"],
    ] as const) {
      assert.equal(readBack(workspace, "resolve", "bell", "--goal", "2", "--choice", choice, "--by", "the person").code, 0);
      assertFreezeRefused(approve(workspace), dir, [new RegExp(`^BLOCKED goal 2 reads narrower than its sentence; the person chose ${choice}; next: the ${who} `)]);
    }
  });
});

test("refused: a breaker finding is open", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", scratchFile(workspace, "f.txt", "Finding: nothing has to ring.")).code, 0);
    assertFreezeRefused(approve(workspace), dir, [/^BLOCKED finding 1 is open: "nothing has to ring\."; next: the person marks finding 1 handled or accepted/]);
    assert.equal(readBack(workspace, "resolve", "bell", "--finding", "1", "--choice", "accepted", "--by", "the person").code, 0);
    assert.equal(approve(workspace).code, 0);
    const approval = readApproval(dir);
    assert.deepEqual(approval.ok && approval.value.findings.map((finding) => [finding.id, finding.status, finding.by]), [[1, "accepted", "the person"]]);
  });
});

test("refused: factory.json does not parse", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    edit(dir, "factory.json", '"requireWrongVersionPerGoal": true', '"requireWrongVersionPerGoal": true,\n  "skipAudit": true');
    // The sentences check needs the manifest too, so it refuses with it; the read-back lines are not repeated.
    assertFreezeRefused(approve(workspace), dir, [
      /^REFUSED manifest factory\.json: skipAudit is an unknown key; next: the writer repairs factory\.json \(check-spec lists every problem\)$/,
      /^REFUSED sentences factory\.json has problems, so its goals were not compared with Spec\.lean; next: the writer /,
    ]);
  });
});

test("refused: a sentence of the person is not word for word in Spec.lean", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    // world.md is not part of what a reading is compared with, so only the sentences check can catch this.
    edit(dir, "world.md", PROMISE_2, PROMISE_2.replace("only if", "only when"));
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED sentences 2 problems; first: world\.md line 2: no "Assumption:" line of Spec\.lean says this word for word; next: the writer makes the keyword lines of Spec\.lean say goals\.md and world\.md word for word .*; a sentence itself changes only on the person's word$/]);
  });
});

test("refused: the folder holds something a component may not hold, or its lakefile is not the generated text", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    write(dir, "notes.txt", "remember to ask about retries\n");
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED layout unknown file: notes\.txt; next: the writer removes what a component may not hold and rewrites lakefile\.toml \(lakefile\.ts bell --write\)$/]);
    rmSync(join(dir, "notes.txt"));
    write(dir, "lakefile.toml", `${read(dir, "lakefile.toml")}moreLeanArgs = ["-DautoImplicit=true"]\n`);
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED layout lakefile\.toml differs from the generated text; next: the writer /]);
    rmSync(join(dir, "lakefile.toml"));
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED layout lakefile\.toml is missing; next: the writer /]);
    writeGeneratedLakefile(dir, "bell");
    assert.equal(approve(workspace).code, 0);
  });
});

test("refused: Spec.lean holds a banned construct", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // Planted before the read-back, so that the scan is the only check that can refuse.
    edit(dir, "Spec.lean", "end Spec\n", "axiom wireIsKind : ∀ w : World, w.pressed = true\n\nend Spec\n");
    readBackAll(workspace);
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED scan Spec\.lean:46:1 axiom .*; next: the writer rewrites that part of Spec\.lean \(scan\.ts lists every finding\)$/]);
  });
});

test("refused: a file that factory.json freezes is not there", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "factory.json", manifestJson("bell").replace('"world.md"', '"world.md",\n    "Bridge.lean"'));
    readBackAll(workspace);
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED files Bridge\.lean is missing; next: the writer provides every file factory\.json freezes$/]);
  });
});

test("several refusals are all printed, each with who acts next", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "different"]);
    write(dir, "notes.txt", "x\n");
    edit(dir, "world.md", PROMISE_2, "a press is always genuine.");
    assertFreezeRefused(approve(workspace), dir, [/^REFUSED sentences /, /^REFUSED layout /, /^BLOCKED goal 2 reads as a different property from its sentence and no choice is recorded; next: the person /]);
  });
});

test("usage errors, bad names and unknown components exit 2 and write nothing", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    for (const args of [["bell"], ["--approved-by", "the person"], ["bell", "--approved-by"], ["bell", "extra", "--approved-by", "the person"], ["bell", "--approved-by", "the person", "--force"], ["bell", "--thaw"]]) {
      const outcome = freeze(workspace, ...args);
      assert.equal(outcome.code, 2, args.join(" "));
      assert.match(outcome.stderr, /^usage: freeze\.ts <component> --approved-by <name>/);
    }
    assert.deepEqual(freeze(workspace, "bell", "--approved-by", ""), { code: 2, stdout: "", stderr: "freeze: the name given to --approved-by is empty\n" });
    assert.equal(freeze(workspace, "bell", "--approved-by", "two\nlines").code, 2);
    assert.equal(freeze(workspace, "bell", "--approved-by", "x".repeat(101)).code, 2);
    assert.deepEqual(freeze(workspace, "ghost", "--approved-by", "the person"), { code: 2, stdout: "", stderr: "freeze: no such component: ghost\n" });
    assert.equal(freeze(workspace, "Bell", "--approved-by", "the person").code, 2);
    assert.equal(existsSync(join(dir, "frozen.sha256")), false);
  });
});
