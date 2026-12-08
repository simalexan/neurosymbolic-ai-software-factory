import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseSpec } from "../../src/spec/parse-spec.ts";
import { readSpec } from "../../src/spec/read-spec.ts";
import { checkSentences, compareManifest, parseGoalsMd, parseWorldMd } from "../../src/spec/sentences.ts";
import { assertClearLines, bellManifest, copyFixture, FIXTURES, withTempDir } from "../component/helpers.ts";

/** The problems of the bell fixture after one file is rewritten. */
function problemsAfter(file: string, change: (text: string) => string): string[] {
  return withTempDir((root) => {
    const dir = copyFixture("bell", root);
    const before = readFileSync(join(dir, file), "utf8");
    const after = change(before);
    assert.notEqual(after, before, "the test changed nothing");
    writeFileSync(join(dir, file), after);
    const result = checkSentences(dir);
    assert.equal(result.ok, result.problems.length === 0);
    assertClearLines(result.problems, root);
    return result.problems;
  });
}

test("goals.md is one numbered line per goal", () => {
  assert.deepEqual(parseGoalsMd("1. First goal.\n2. Second goal.\n"), {
    goals: [
      { number: 1, sentence: "First goal.", line: 1 },
      { number: 2, sentence: "Second goal.", line: 2 },
    ],
    problems: [],
  });
  assert.deepEqual(parseGoalsMd("\n1. First goal.\n\n2. Second goal.").problems, []);
});

test("anything in goals.md that is not a goal line is a problem: words that never reach Lean", () => {
  const problemsOf = (text: string): string[] => parseGoalsMd(text).problems;
  assert.deepEqual(problemsOf("# Goals\n1. First goal.\n"), ['line 1 is not a goal line "<number>. <sentence>"']);
  assert.deepEqual(problemsOf("1. First goal.\n   except on holidays\n"), ['line 2 is not a goal line "<number>. <sentence>"']);
  for (const line of ["1) First goal.", "1.First goal.", " 1. First goal.", "- First goal.", "01. First goal.", "0. First goal.", "Goal 1: First goal.", "1."]) {
    assert.deepEqual(problemsOf(`${line}\n`), ['line 1 is not a goal line "<number>. <sentence>"', "no goal line found"], line);
  }
  assert.match(problemsOf("1. First goal. \n")[0] ?? "", /^line 1: the sentence starts or ends with a space/);
  assert.match(problemsOf("1.  First goal.\n")[0] ?? "", /^line 1: the sentence starts or ends with a space/);
  assert.match(problemsOf("1. First\tgoal.\n")[0] ?? "", /^line 1: the sentence holds a tab/);
  assert.match(problemsOf("1. Ends a comment -/ early.\n")[0] ?? "", /^line 1: the sentence holds a Lean comment delimiter/);
  assert.deepEqual(problemsOf("1. First goal.\r\n"), ["the file has carriage returns (line ends must be LF)"]);
  assert.deepEqual(problemsOf(""), ["no goal line found"]);
});

test("goals in goals.md are numbered 1, 2, 3 with no gap and no repeat", () => {
  assert.deepEqual(parseGoalsMd("1. A.\n3. B.\n").problems, ["goals must be numbered 1, 2, 3 in order with no gaps; found 1, 3"]);
  assert.deepEqual(parseGoalsMd("2. A.\n1. B.\n").problems, ["goals must be numbered 1, 2, 3 in order with no gaps; found 2, 1"]);
  assert.deepEqual(parseGoalsMd("1. A.\n1. B.\n").problems, ["line 2: goal 1 appears twice (first at line 1)", "goals must be numbered 1, 2, 3 in order with no gaps; found 1, 1"]);
});

test("world.md is one dashed line per promise, and may be empty", () => {
  assert.deepEqual(parseWorldMd("- The wire repeats.\n- The wire reorders.\n"), {
    promises: [
      { sentence: "The wire repeats.", line: 1 },
      { sentence: "The wire reorders.", line: 2 },
    ],
    problems: [],
  });
  assert.deepEqual(parseWorldMd(""), { promises: [], problems: [] });
  const problemsOf = (text: string): string[] => parseWorldMd(text).problems;
  for (const line of ["* The wire repeats.", "-The wire repeats.", "The wire repeats.", "# The world", "  - nested", "1. The wire repeats.", "-"]) {
    assert.deepEqual(problemsOf(`${line}\n`), ['line 1 is not a promise line "- <sentence>"'], line);
  }
  assert.deepEqual(problemsOf("- The wire repeats.\n- The wire repeats.\n"), ["line 2 repeats line 1"]);
  assert.match(problemsOf("-  The wire repeats.\n")[0] ?? "", /^line 1: the sentence starts or ends with a space/);
});

test("the fixture's sentences agree", () => {
  const result = checkSentences(join(FIXTURES, "bell"));
  assert.deepEqual(result, { ok: true, detail: "2 goals and 3 assumptions agree with Spec.lean", problems: [] });
});

test("one changed character in a goal sentence is caught, on either side", () => {
  assert.deepEqual(problemsAfter("goals.md", (text) => text.replace("at most once", "at most twice")), [
    'goals.md line 1: goal 1 is not word for word the "Goal 1:" line of Spec.lean (line 48); they first differ at character 24',
  ]);
  assert.deepEqual(problemsAfter("Spec.lean", (text) => text.replace("Goal 2: The bell never rings", "Goal 2: The bell seldom rings")), [
    'goals.md line 2: goal 2 is not word for word the "Goal 2:" line of Spec.lean (line 52); they first differ at character 10',
  ]);
  for (const change of [(text: string) => text.replace("The bell rings", "the bell rings"), (text: string) => text.replace("arrives.", "arrives"), (text: string) => text.replace("once, however", "once,  however"), (text: string) => text.replace("once, however", "once; however")]) {
    assert.equal(problemsAfter("goals.md", change).length, 1);
  }
});

test("a goal on one side only is caught", () => {
  assert.deepEqual(problemsAfter("goals.md", (text) => `${text}3. The bell is loud.\n`), ['goals.md line 3: goal 3 has no "Goal 3:" line in Spec.lean']);
  assert.deepEqual(problemsAfter("goals.md", (text) => text.split("\n").slice(0, 1).join("\n")), ['Spec.lean line 52: "Goal 2:" has no goal 2 in goals.md']);
  // Swapping the two sentences keeps both files well formed and still fails twice.
  assert.equal(problemsAfter("goals.md", (text) => text.replace("1. The bell rings at most once, however many times the press arrives.", "1. X").replace("2. The bell never rings if the button was never pressed.", "2. The bell rings at most once, however many times the press arrives.").replace("1. X", "1. The bell never rings if the button was never pressed.")).length, 2);
});

test("a promise without an assumption line, and an assumption line without a promise, are caught", () => {
  assert.deepEqual(problemsAfter("world.md", (text) => `${text}- the bell has power.\n`), ['world.md line 4: no "Assumption:" line of Spec.lean says this word for word']);
  assert.deepEqual(problemsAfter("world.md", (text) => text.replace("- a press arrives only if the button was really pressed.\n", "")), ['Spec.lean line 45: this "Assumption:" sentence is not a line of world.md']);
  assert.deepEqual(problemsAfter("world.md", (text) => text.replace("any number of times", "any number of times at all")), [
    'world.md line 1: no "Assumption:" line of Spec.lean says this word for word',
    'Spec.lean line 41: this "Assumption:" sentence is not a line of world.md',
  ]);
  assert.deepEqual(problemsAfter("Spec.lean", (text) => text.replace("  pressed : Bool\n", "  pressed : Bool\n  /-- Assumption: the bell is never stolen. -/\n  present : Bool\n")), [
    'Spec.lean line 45: this "Assumption:" sentence is not a line of world.md',
  ]);
});

test("the same promise twice does not count for two assumption lines", () => {
  assert.deepEqual(problemsAfter("world.md", (text) => text.replace("- a press arrives only if the button was really pressed.", "- the wire delivers calls in any order and any number of times.")), [
    "world.md line 2 repeats line 1",
    'Spec.lean line 45: this "Assumption:" sentence is not a line of world.md',
  ]);
});

test("grammar problems of each file are reported under the file's name", () => {
  assert.deepEqual(problemsAfter("goals.md", (text) => `# Goals\n${text}`), ['goals.md line 1 is not a goal line "<number>. <sentence>"']);
  assert.deepEqual(problemsAfter("world.md", (text) => `${text}also: the weather is fine\n`), ['world.md line 4 is not a promise line "- <sentence>"']);
  assert.equal(problemsAfter("Spec.lean", (text) => text.replace("/-- Sub-goal 3:", "/-- Sub-goal 4:")).some((problem) => problem.startsWith('Spec.lean "Sub-goal N:" lines must be numbered')), true);
});

test("a manifest whose goals do not name the declarations under the goal lines is caught", () => {
  const swapped = bellManifest();
  swapped["goals"] = [
    { id: 1, statement: "Spec.Goal2", theorem: "Verdict.goal1" },
    { id: 2, statement: "Spec.Goal1", theorem: "Verdict.goal2" },
  ];
  assert.deepEqual(problemsAfter("factory.json", () => JSON.stringify(swapped)), [
    'factory.json: the statement of goal 1 is Spec.Goal2, but the "Goal 1:" line of Spec.lean (line 48) is above Spec.Goal1',
    'factory.json: the statement of goal 2 is Spec.Goal1, but the "Goal 2:" line of Spec.lean (line 52) is above Spec.Goal2',
  ]);
  const fewer = bellManifest();
  fewer["goals"] = [{ id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" }];
  assert.deepEqual(problemsAfter("factory.json", () => JSON.stringify(fewer)), ['factory.json lists 1 goals and Spec.lean has 2 "Goal N:" lines']);
  const noBridge = bellManifest();
  noBridge["bridge"] = null;
  assert.deepEqual(problemsAfter("factory.json", () => JSON.stringify(noBridge)), ["Spec.lean has sub-goals, but factory.json names no bridge that ties them to the goals"]);
  assert.deepEqual(problemsAfter("factory.json", () => "{}").at(-1), "factory.json has problems, so its goals were not compared with Spec.lean");
});

test("a bridge without sub-goals is caught", () => {
  const spec = parseSpec("namespace Spec\n/-- Goal 1: x -/\ndef Goal1 (h : Handler) : Prop :=\n  True\nend Spec\n");
  const goals = [{ id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" }];
  assert.deepEqual(compareManifest({ goals, bridge: { statement: "Spec.Bridge", theorem: "Bridge.holds" } }, spec), ['factory.json names a bridge, but Spec.lean has no "Sub-goal N:" line']);
  assert.deepEqual(compareManifest({ goals, bridge: null }, spec), []);
});

test("a missing file is a problem, and the files that are there are still checked", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    rmSync(join(dir, "goals.md"));
    writeFileSync(join(dir, "world.md"), "no dash\n");
    assert.deepEqual(checkSentences(dir).problems, ["goals.md is missing", 'world.md line 1 is not a promise line "- <sentence>"']);
    rmSync(join(dir, "Spec.lean"));
    assert.deepEqual(checkSentences(dir).problems, ["goals.md is missing", "Spec.lean is missing", 'world.md line 1 is not a promise line "- <sentence>"']);
    assert.deepEqual(checkSentences(join(root, "nowhere")).problems, ["goals.md is missing", "world.md is missing", "Spec.lean is missing"]);
  });
});

test("readSpec gives the parsed lines of a clean Spec and the problems of any other", () => {
  const clean = readSpec(join(FIXTURES, "bell"));
  assert.equal(clean.ok, true);
  if (clean.ok) assert.deepEqual(clean.value.assumptions.map((entry) => entry.sentence).length, 3);
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    writeFileSync(join(dir, "Spec.lean"), "-- Goal 1: only a comment\n");
    assert.deepEqual(readSpec(dir), { ok: false, problems: ['Spec.lean line 1: "Goal 1:" is not written as a one-line doc comment "/-- Goal 1: <sentence> -/"', 'Spec.lean no "Goal N:" line found'] });
    rmSync(join(dir, "Spec.lean"));
    assert.deepEqual(readSpec(dir), { ok: false, problems: ["Spec.lean is missing"] });
  });
});
