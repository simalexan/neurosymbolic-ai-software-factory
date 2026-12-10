// What blocks approval, one condition at a time, through the command line on temporary
// components. Each test ends on the line `status` prints and on who it says acts next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { assertEveryRefusalNamesWhoIsNext, assertNoComponentPath, edit, GOAL_1, GOAL_2, makeBell, read, readBack, readBackAll, reading, refusals, scratchFile, withWorkspace, write, type Workspace } from "./helpers.ts";

function status(workspace: Workspace, ...flags: string[]): { code: number; lines: string[] } {
  const outcome = readBack(workspace, "status", "bell", ...flags);
  assertNoComponentPath(outcome, workspace);
  if (outcome.code === 1) assertEveryRefusalNamesWhoIsNext(outcome);
  else assert.deepEqual(refusals(outcome), []);
  return { code: outcome.code, lines: outcome.stdout.split("\n").filter((line) => line !== "") };
}

function resolve(workspace: Workspace, goal: number, choice: string): void {
  const outcome = readBack(workspace, "resolve", "bell", "--goal", String(goal), "--choice", choice, "--by", "the person");
  assert.equal(outcome.code, 0, outcome.stdout + outcome.stderr);
}

const NEW_GOAL_2 = "The bell stays silent whenever the button was never pressed.";

test("a goal without a reading blocks, and the writer is next", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.deepEqual(status(workspace), {
      code: 1,
      lines: [
        "BLOCKED goal 1 has no reading; next: the main session runs the read-back (bundle, a fresh reader, save, record)",
        "BLOCKED goal 2 has no reading; next: the main session runs the read-back (bundle, a fresh reader, save, record)",
        "READ-BACK blocked (2)",
      ],
    });
    readBackAll(workspace, "bell", ["same"]);
    assert.deepEqual(status(workspace), {
      code: 1,
      lines: ["ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal", "BLOCKED goal 2 has no reading; next: the main session runs the read-back (bundle, a fresh reader, save, record)", "READ-BACK blocked (1)"],
    });
  });
});

test("every goal read back as same: nothing blocks", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace);
    assert.deepEqual(status(workspace), { code: 0, lines: ["ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal", "ok goal 2 same (compared by agent): the reading blocks nothing; only rows clear a goal", "READ-BACK clear: nothing blocks approval"] });
  });
});

test("a reading made against an older Spec.lean blocks, whatever the edit was", () => {
  for (const [from, to] of [
    ["w.calls ≤ 1", "w.calls ≤ 2"],
    ["/-- Every feature goal. -/", "/-- Every feature goal, in order. -/"],
    ["end Spec\n", "end Spec\n\n"],
  ] as const) {
    withWorkspace((workspace) => {
      const dir = makeBell(workspace);
      readBackAll(workspace);
      edit(dir, "Spec.lean", from, to);
      assert.deepEqual(status(workspace), {
        code: 1,
        lines: [
          "BLOCKED goal 1 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)",
          "BLOCKED goal 2 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)",
          "READ-BACK blocked (2)",
        ],
      });
    });
  }
});

test("a comparison other than same blocks until the person picks", () => {
  const expected: Readonly<Record<string, string>> = {
    narrower: "reads narrower than its sentence",
    different: "reads as a different property from its sentence",
    empty: "reads as empty (true of any code, or of none)",
  };
  for (const [comparison, words] of Object.entries(expected)) {
    withWorkspace((workspace) => {
      makeBell(workspace);
      readBackAll(workspace, "bell", ["same", comparison]);
      assert.deepEqual(status(workspace), {
        code: 1,
        lines: ["ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal", `BLOCKED goal 2 ${words} and no choice is recorded; next: the person picks keep-lean, change-lean or change-sentence for goal 2 (resolve)`, "READ-BACK blocked (1)"],
      });
    });
  }
});

test("change-lean blocks until the Lean was changed and read again", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    resolve(workspace, 2, "change-lean");
    assert.equal(
      status(workspace).lines[1],
      "BLOCKED goal 2 reads narrower than its sentence; the person chose change-lean; next: the writer changes the Lean of goal 2 in Spec.lean, then the main session runs the read-back again (bundle, a fresh reader, save, record)",
    );
    edit(dir, "Spec.lean", "w.pressed = false → h.ringsFrom", "w.pressed = false → True → h.ringsFrom");
    assert.equal(status(workspace).lines[1], "BLOCKED goal 2 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)");
    readBackAll(workspace);
    assert.equal(status(workspace).code, 0);
  });
});

test("change-sentence blocks until the person rewrote the goal, then until the new sentence is translated and read", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "different"]);
    resolve(workspace, 2, "change-sentence");
    assert.equal(status(workspace).lines[1], "BLOCKED goal 2 reads as a different property from its sentence; the person chose change-sentence; next: the person rewrites goal 2 in goals.md");
    // Only goals.md is rewritten so far: the Lean and its comment still wait for the writer.
    edit(dir, "goals.md", GOAL_2, NEW_GOAL_2);
    assert.equal(
      status(workspace).lines[1],
      "BLOCKED goal 2 reads as a different property from its sentence; the person chose change-sentence and the sentence has been rewritten; next: the writer translates the new sentence of goal 2 into Spec.lean, then the main session runs the read-back again (bundle, a fresh reader, save, record)",
    );
    edit(dir, "Spec.lean", GOAL_2, NEW_GOAL_2);
    assert.equal(status(workspace).code, 1);
    readBackAll(workspace);
    assert.equal(status(workspace).code, 0);
  });
});

test("keep-lean blocks while goals.md has not been rewritten, then until the comment of Spec.lean follows and the goal is read again", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    resolve(workspace, 2, "keep-lean");
    const blockedLine = "BLOCKED goal 2 reads narrower than its sentence; the person chose keep-lean; next: the person rewrites goal 2 in goals.md so that it says what the Lean says";
    assert.equal(status(workspace).lines[1], blockedLine);

    // Planted: goals.md changes, and so does its hash, but the sentence of goal 2 is the same.
    write(dir, "goals.md", `1. ${GOAL_1}\n\n2. ${GOAL_2}\n`);
    assert.equal(status(workspace).lines[1], blockedLine);
    // Planted: another goal's sentence is rewritten. Goal 2 still says what it said.
    write(dir, "goals.md", `1. ${GOAL_1.replace("at most once", "no more than once")}\n2. ${GOAL_2}\n`);
    assert.equal(status(workspace).lines[1], blockedLine);

    write(dir, "goals.md", `1. ${GOAL_1}\n2. ${NEW_GOAL_2}\n`);
    // The freeze holds goals.md to the comments of Spec.lean, so "clear" here would only send the person to a refusal.
    assert.deepEqual(status(workspace), {
      code: 1,
      lines: [
        "ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal",
        "BLOCKED goal 2 reads narrower than its sentence; the person chose keep-lean and the sentence has been rewritten; next: the writer makes the \"Goal 2:\" comment of Spec.lean say the sentence of goals.md word for word (check-spec shows the difference), then the main session runs the read-back again (bundle, a fresh reader, save, record)",
        "READ-BACK blocked (1)",
      ],
    });
    // The writer makes the comment follow. That changes Spec.lean, so every reading is outdated and is read again.
    edit(dir, "Spec.lean", GOAL_2, NEW_GOAL_2);
    assert.equal(status(workspace).lines[1], "BLOCKED goal 2 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)");
    readBackAll(workspace);
    assert.equal(status(workspace).code, 0);
  });
});

test("a goal compared as same and rewritten afterwards must be compared again", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    edit(dir, "goals.md", GOAL_2, NEW_GOAL_2);
    assert.deepEqual(status(workspace), {
      code: 1,
      lines: [
        "ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal",
        "BLOCKED goal 2 was compared with an earlier sentence; next: the writer makes the \"Goal 2:\" comment of Spec.lean say the sentence of goals.md word for word (check-spec shows the difference), then the main session runs the read-back again (bundle, a fresh reader, save, record)",
        "READ-BACK blocked (1)",
      ],
    });
    edit(dir, "Spec.lean", GOAL_2, NEW_GOAL_2);
    assert.equal(status(workspace).lines[1], "BLOCKED goal 2 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)");
    readBackAll(workspace);
    assert.equal(status(workspace).code, 0);
  });
});

test("an open breaker finding blocks until the person marks it handled or accepted", () => {
  for (const mark of ["handled", "accepted"]) {
    withWorkspace((workspace) => {
      makeBell(workspace);
      readBackAll(workspace);
      const file = scratchFile(workspace, "DoNothing.lean", "/-\nFinding: An implementation that does nothing meets every goal, so the goals only forbid.\nKind: do-nothing-passes\nGoal: all\n-/\nimport Spec\n");
      assert.equal(readBack(workspace, "breaker", "bell", "--finding", file).code, 0);
      assert.deepEqual(status(workspace).lines.slice(2), [
        'BLOCKED finding 1 is open: "An implementation that does nothing meets every goal, so the goals only forbid."; next: the person marks finding 1 handled or accepted (resolve --finding 1)',
        "READ-BACK blocked (1)",
      ]);
      const marked = readBack(workspace, "resolve", "bell", "--finding", "1", "--choice", mark, "--by", "the person");
      assert.equal(marked.stdout, `ok resolve finding 1: ${mark} by the person\n`);
      assert.deepEqual(status(workspace).lines.slice(2), [`ok finding 1 ${mark} by the person: "An implementation that does nothing meets every goal, so the goals only forbid."`, "READ-BACK clear: nothing blocks approval"]);
    });
  }
});

test("a finding about one goal says which, and a finding without a marked first line is named by its first line", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace);
    const file = scratchFile(workspace, "finding.txt", "Two presses with the same id collide.\nDetails follow.\n");
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", file, "--goal", "2").code, 0);
    assert.equal(status(workspace).lines[2], 'BLOCKED finding 1 is open (goal 2): "Two presses with the same id collide."; next: the person marks finding 1 handled or accepted (resolve --finding 1)');
  });
});

test("a file status cannot read blocks; it is never read as clear", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    edit(dir, "factory.json", '"factory": 1', '"factory": 2');
    const broken = status(workspace);
    assert.equal(broken.code, 1);
    assert.equal(broken.lines[0], "BLOCKED factory.json cannot be used: factory.json: factory must be 1, found 2; next: the writer repairs factory.json (check-spec lists every problem)");
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    write(dir, "goals.md", `Goals\n1. ${GOAL_1}\n2. ${GOAL_2}\n`);
    const broken = status(workspace);
    assert.equal(broken.code, 1);
    assert.match(broken.lines[0] ?? "", /^BLOCKED goal-files cannot be used: goals\.md line 1 is not a goal line .*; next: the writer restores Spec\.lean, goals\.md and world\.md to their form/);
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    write(dir, "readback.json", "{}\n");
    const broken = status(workspace);
    assert.equal(broken.code, 1);
    assert.match(broken.lines[0] ?? "", /^BLOCKED readback\.json cannot be used: readback\.json: factory is missing \(and 4 more\); next: the person decides whether readback\.json is restored from version control or deleted/);
  });
});

test("goals.md and factory.json must list the same goals", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace);
    write(dir, "goals.md", `1. ${GOAL_1}\n`);
    assert.equal(status(workspace).lines[1], "BLOCKED goal 2 is listed in factory.json and has no sentence in goals.md; next: the writer makes factory.json and Spec.lean list exactly the goals of goals.md");
    write(dir, "goals.md", `1. ${GOAL_1}\n2. ${GOAL_2}\n3. The bell is never stolen.\n`);
    assert.equal(status(workspace).lines[2], "BLOCKED goals goals.md has 3 goals and factory.json lists 2; next: the writer makes factory.json and Spec.lean list exactly the goals of goals.md");
  });
});

test("--readings prints each sentence beside its reading, and the finding in full", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace);
    assert.equal(readBack(workspace, "breaker", "bell", "--finding", scratchFile(workspace, "f.txt", "Finding: nothing has to ring.\nSecond line.\n")).code, 0);
    const outcome = readBack(workspace, "status", "bell", "--readings");
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.split("\n").slice(0, 9), [
      "ok goal 1 same (compared by agent): the reading blocks nothing; only rows clear a goal",
      "    sentence:",
      `      ${GOAL_1}`,
      "    reading:",
      ...reading(1)
        .trim()
        .split("\n")
        .map((line) => `      ${line}`),
      "ok goal 2 same (compared by agent): the reading blocks nothing; only rows clear a goal",
    ]);
    assert.equal(outcome.stdout.includes("    finding:\n      Finding: nothing has to ring.\n      Second line.\n"), true);
  });
});

test("status is the same bytes on every run, and changes no file", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    const before = read(dir, "readback.json");
    const first = readBack(workspace, "status", "bell", "--readings");
    const second = readBack(workspace, "status", "bell", "--readings");
    assert.deepEqual(first, second);
    assert.equal(read(dir, "readback.json"), before);
  });
});
