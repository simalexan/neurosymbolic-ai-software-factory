// `save`: the reader's whole answer split into one reading file per goal, and every way it refuses.
// `record` after it: `same` refused for a reading that says it could not read, suspects emptiness,
// or lists a name the goal uses under Gaps:.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { splitAnswer } from "../../src/readback/answer.ts";
import { gapNames, goalUses, whySameIsRefused } from "../../src/readback/reading-check.ts";
import { readReadBack } from "../../src/readback/record-file.ts";
import { approve, assertEveryRefusalNamesWhoIsNext, assertNoComponentPath, edit, makeBell, read, readBack, readBackAll, reading, scratchFile, SPEC_LEAN, withWorkspace, type Workspace } from "./helpers.ts";

const GAPS_NONE = "Gaps: none";

function answer(...blocks: string[]): string {
  return `${blocks.join("\n")}\n${GAPS_NONE}\n`;
}

function save(workspace: Workspace, text: string): ReturnType<typeof readBack> {
  return readBack(workspace, "save", "bell", "--answer", scratchFile(workspace, "answer.txt", text));
}

function refused(outcome: ReturnType<typeof readBack>, workspace: Workspace, pattern: RegExp): void {
  assert.equal(outcome.code, 1, outcome.stdout + outcome.stderr);
  assert.match(outcome.stdout, pattern);
  assertEveryRefusalNamesWhoIsNext(outcome);
  assertNoComponentPath(outcome, workspace);
}

function folderOf(workspace: Workspace): string {
  return join(workspace.transient, "readings", "bell");
}

test("save writes one reading per goal with the closing Gaps: line, prints a record line for each, and records nothing", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    const outcome = save(workspace, `\n${answer(reading(1), reading(2))}\n`);
    const folder = folderOf(workspace);
    const one = join(folder, "goal-1.txt");
    const two = join(folder, "goal-2.txt");
    assert.deepEqual(outcome, {
      code: 0,
      stderr: "",
      stdout: [
        `ok save goal 1: ${one}`,
        `ok save goal 2: ${two}`,
        "SAVED bell: 2 readings, nothing recorded; next: the main session compares each reading with the sentence of its goal in goals.md and runs the line below for it, with --comparison same, narrower, different or empty",
        `node .claude/factory/bin/read-back.ts record bell --goal 1 --reading ${one} --comparison <comparison>`,
        `node .claude/factory/bin/read-back.ts record bell --goal 2 --reading ${two} --comparison <comparison>`,
        "",
      ].join("\n"),
    });
    assert.equal(read(folder, "goal-1.txt"), `${reading(1).trim()}\n${GAPS_NONE}\n`);
    assert.deepEqual(readdirSync(folder).sort(), ["goal-1.txt", "goal-2.txt"]);
    assert.deepEqual(readReadBack(dir), { ok: true, value: null });

    // Each printed line, with a comparison in place of the placeholder, records its reading.
    const recordLines = outcome.stdout.split("\n").filter((line) => line.startsWith("node "));
    for (const line of recordLines) {
      const argv = line.replace("<comparison>", "same").split(" ").slice(2);
      assert.equal(readBack(workspace, ...argv).code, 0, line);
    }
    const stored = readReadBack(dir);
    assert.deepEqual(stored.ok && stored.value?.goals.map((goal) => goal.reading), [`${reading(1).trim()}\n${GAPS_NONE}`, `${reading(2).trim()}\n${GAPS_NONE}`]);
  });
});

test("save replaces the readings of an earlier save, and leaves no reading of a goal that is gone", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    const folder = folderOf(workspace);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "goal-3.txt"), "Goal 3\nan older answer\n");
    writeFileSync(join(folder, "notes.txt"), "the main session's own file\n");
    assert.equal(save(workspace, answer(reading(1), reading(2))).code, 0);
    assert.deepEqual(readdirSync(folder).sort(), ["goal-1.txt", "goal-2.txt", "notes.txt"]);
  });
});

test("save refuses an answer whose blocks are not the goals of factory.json, or that is not in the reader's form", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    const cases: [string, RegExp][] = [
      ["contaminated: my prompt held a sentence about what the goals mean\n", /^REFUSED save the answer file holds no block that opens with a line "Goal <N>"; next: the main session saves the reader's whole answer/],
      [`Here is my reading.\n${answer(reading(1), reading(2))}`, /^REFUSED save the answer file holds text before its first line "Goal 1"; next: the main session /],
      [answer(reading(1)), /^REFUSED save the answer file has blocks for goals 1, in that order, and factory\.json lists goals 1 and 2; next: the main session /],
      [answer(reading(2), reading(1)), /^REFUSED save the answer file has blocks for goals 2 and 1, in that order, and factory\.json lists goals 1 and 2; next: /],
      [answer(reading(1), reading(1), reading(2)), /^REFUSED save the answer file has blocks for goals 1, 1 and 2, in that order/],
      [answer(reading(1), reading(2), reading(3)), /^REFUSED save the answer file has blocks for goals 1, 2 and 3, in that order/],
      [`${reading(1)}${reading(2)}`, /^REFUSED save the answer file has no closing line "Gaps: \.\.\."; next: /],
      [`${reading(1)}Gaps: none\n${reading(2)}`, /^REFUSED save the answer file has its "Gaps:" line before the block of goal 2/],
      [`${answer(reading(1), reading(2))}Gaps: none\n`, /^REFUSED save the answer file has 2 lines that start with "Gaps:"/],
      [`${answer(reading(1), reading(2))}I hope this helps.\n`, /^REFUSED save the answer file holds text after its closing "Gaps:" line/],
      [answer(reading(1), "Goal 2\nGuarantees:\tnothing"), /^REFUSED save the answer file holds a tab, another control character or an invisible character on line 7; next: /],
      [answer(reading(1), `Goal 2\n${"x".repeat(8000)}`), /^REFUSED save the reading of goal 2 is longer than 8000 characters; next: /],
    ];
    for (const [text, pattern] of cases) refused(save(workspace, text), workspace, pattern);
    assert.equal(existsSync(folderOf(workspace)), false, "a refused answer writes no reading");
  });
});

test("save cannot run on a missing answer file or a malformed command line, and refuses a frozen component", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.deepEqual(readBack(workspace, "save", "bell", "--answer", join(workspace.scratch, "none.txt")), { code: 2, stdout: "", stderr: "read-back: the answer file does not exist\n" });
    assert.equal(readBack(workspace, "save", "bell").code, 2);
    assert.equal(readBack(workspace, "save", "bell", "--reading", scratchFile(workspace, "a.txt", answer(reading(1), reading(2)))).code, 2);
  });
  withWorkspace((workspace) => {
    makeBell(workspace);
    readBackAll(workspace);
    assert.equal(approve(workspace).code, 0);
    refused(save(workspace, answer(reading(1), reading(2))), workspace, /^REFUSED save the goals of bell are frozen, and a reading of a frozen goal is closed; next: the person thaws/);
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    edit(dir, "factory.json", '"bridge": null,', "");
    refused(save(workspace, answer(reading(1), reading(2))), workspace, /^REFUSED save factory\.json: bridge is missing; next: the writer repairs factory\.json/);
  });
});

test("save refuses to write through a link in place of the readings folder", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    mkdirSync(workspace.transient, { recursive: true });
    const elsewhere = join(workspace.scratch, "elsewhere");
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, join(workspace.transient, "readings"));
    const outcome = save(workspace, answer(reading(1), reading(2)));
    assert.equal(outcome.code, 2);
    assert.match(outcome.stderr, /^read-back: the readings folder of the transient directory is not a real folder/);
    assert.deepEqual(readdirSync(elsewhere), []);
  });
});

test("save says which readings record refuses as same, and why", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    const suspected = "Goal 2\nGuarantees: nothing.\nEmpty: suspected, true of any code — the world has no history with a press.";
    const outcome = save(workspace, answer(reading(1), suspected));
    assert.equal(outcome.code, 0);
    assert.match(outcome.stdout, /^ok save goal 1: \S+goal-1\.txt$/m);
    assert.match(outcome.stdout, /^ok save goal 2: \S+goal-2\.txt; same is refused for it: the reading of goal 2 says "Empty: suspected"$/m);
  });
});

// ---------------------------------------------------------------------------------------------
// record: same refused
// ---------------------------------------------------------------------------------------------

function record(workspace: Workspace, goal: number, text: string, comparison: string): ReturnType<typeof readBack> {
  return readBack(workspace, "record", "bell", "--goal", String(goal), "--reading", scratchFile(workspace, `r-${goal}.txt`, text), "--comparison", comparison);
}

test("record refuses same for a reading that says it could not read the goal or suspects it is empty, and takes every other comparison", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    const unreadable = "Goal 1\nGuarantees: not readable — line 59 uses a name I cannot unfold.\nGaps: none";
    const suspected = "Goal 1\nGuarantees: at most one ring.\nEmpty: suspected, true of no code — it must hold before any call.\nGaps: none";
    refused(record(workspace, 1, unreadable, "same"), workspace, /^REFUSED record the reading of goal 1 says "not readable", so it is not recorded as same; next: the main session records goal 1 as narrower, different or empty, and the person picks$/m);
    refused(record(workspace, 1, suspected, "same"), workspace, /^REFUSED record the reading of goal 1 says "Empty: suspected", so it is not recorded as same; next: the main session records goal 1 as different and gives that line to the breaker as a lead; empty once a finding shows it$/m);
    refused(record(workspace, 1, suspected.replace("Empty: suspected", "empty:  Suspected"), "same"), workspace, /says "Empty: suspected"/);
    for (const comparison of ["narrower", "different", "empty"]) assert.equal(record(workspace, 1, suspected, comparison).code, 0, comparison);
    assert.equal(record(workspace, 1, unreadable, "different").code, 0);
    // "no" is not a suspicion.
    assert.equal(record(workspace, 1, `${reading(1)}Gaps: none`, "same").code, 0);
  });
});

test("record refuses same for a reading whose Gaps: line names a name the goal uses, directly or through what it uses", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // Goal 2 alone now uses Nat.zero; both goals reach Call.press through World.
    edit(dir, "Spec.lean", "h.ringsFrom h.init w.calls = 0", "h.ringsFrom h.init w.calls = Nat.zero");
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    const withGaps = (goal: number, gaps: string): string => `${reading(goal)}Gaps: ${gaps}`;
    refused(record(workspace, 2, withGaps(2, "`Nat.zero`"), "same"), workspace, /^REFUSED record the reading of goal 2 lists under Gaps: Nat\.zero, a name goal 2 uses, so it is not recorded as same; next: the main session records goal 2 as narrower or different, and the person picks$/m);
    assert.equal(record(workspace, 1, withGaps(1, "Nat.zero (used by another goal)"), "same").code, 0, "goal 1 does not use Nat.zero");
    refused(record(workspace, 1, withGaps(1, "Call.press, zero"), "same"), workspace, /lists under Gaps: Call\.press, a name goal 1 uses, so/);
    refused(record(workspace, 1, withGaps(1, "press, Spec.Handler.ringsFrom"), "same"), workspace, /lists under Gaps: press and Spec\.Handler\.ringsFrom, names goal 1 uses, so/);
    // A name the Lean does not spell cannot be tied to a goal.
    assert.equal(record(workspace, 2, withGaps(2, "Foo.bar"), "same").code, 0);
    assert.equal(record(workspace, 2, withGaps(2, "`Nat.zero`"), "narrower").code, 0);
  });
});

test("the gap names, the goal's reach and the refusal are pure functions of the texts", () => {
  assert.deepEqual(gapNames("Goal 1\nGaps: none"), []);
  assert.deepEqual(gapNames("Gaps: none — every name is defined."), []);
  assert.deepEqual(gapNames("Gaps: `Factory.Machine`, `Factory.Machine.run`"), ["Factory.Machine", "Factory.Machine.run"]);
  assert.deepEqual(gapNames("Gaps: Factory.Machine (from the import), Machine.Never; «odd»"), ["Factory.Machine", "Machine.Never"]);
  assert.deepEqual(gapNames("Guarantees: nothing about Gaps: here\nDoes not say: x"), []);

  const spec = `${SPEC_LEAN}\nnamespace Spec\ndef Goal3 (h : Handler) : Prop := Goal1 h ∧ Factory.Machine.run = 0\nend Spec\n`;
  assert.equal(goalUses(spec, 1, "Call.press"), true, "through World");
  assert.equal(goalUses(spec, 1, "ringsFrom"), true);
  assert.equal(goalUses(spec, 1, "Machine.run"), false);
  assert.equal(goalUses(spec, 3, "Machine.run"), true, "the reader's shorter spelling of a name of the Lean");
  assert.equal(goalUses(spec, 3, "Call.press"), true, "through Goal1");
  assert.equal(goalUses(spec, 2, "Goal3"), false);
  assert.equal(goalUses(spec, 7, "Call.press"), false, "no such goal");
  // Comments are not the Lean.
  assert.equal(goalUses(`${SPEC_LEAN}-- Goal1 Nat.zero\n`, 1, "Nat.zero"), false);

  assert.equal(whySameIsRefused(`${reading(1)}Gaps: none`, SPEC_LEAN, 1), null);
  assert.equal(whySameIsRefused("Goal 1\nGuarantees: not readable", SPEC_LEAN, 1)?.what, "records goal 1 as narrower, different or empty, and the person picks");

  const split = splitAnswer(answer("Goal 1\nGuarantees: one.", "Goal 2\n\nGuarantees: two.\n"), [1, 2]);
  assert.deepEqual(split, { ok: true, readings: [{ goal: 1, text: "Goal 1\nGuarantees: one.\nGaps: none" }, { goal: 2, text: "Goal 2\n\nGuarantees: two.\nGaps: none" }] });
  assert.deepEqual(splitAnswer(answer("Goal 1"), [1, 2]), { ok: false, problem: "has blocks for goals 1, in that order, and factory.json lists goals 1 and 2" });
});
