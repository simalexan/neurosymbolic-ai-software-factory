import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { expectedDocs } from "../../src/spec/expected-docs.ts";
import { parseSpec } from "../../src/spec/parse-spec.ts";
import { FIXTURES } from "../component/helpers.ts";

/** A small Spec that follows the grammar; each test damages one thing in it. */
const GOOD = `namespace Spec

structure Handler where
  State : Type
  init : State
  /-- Assumption: one call is handled at a time. -/
  step : State → Nat → State

/-- Bound: at most three calls are modelled. -/
def maxCalls : Nat := 3

/-- Goal 1: Nothing is lost. -/
def Goal1 (h : Handler) : Prop :=
  True

/-- Goal 2: Nothing is counted twice. -/
def Goal2 (h : Handler) : Prop :=
  True

/-- Sub-goal 1: The start is empty. -/
def Sub1 (h : Handler) : Prop :=
  True

end Spec
`;

function problemsAfter(from: string, to: string): string[] {
  assert.equal(GOOD.includes(from), true, `the test replaces text that is not there: ${from}`);
  return parseSpec(GOOD.replace(from, to)).problems;
}

test("the small good Spec parses with no problem", () => {
  assert.deepEqual(parseSpec(GOOD), {
    goals: [
      { number: 1, sentence: "Nothing is lost.", line: 12, declaration: "Spec.Goal1" },
      { number: 2, sentence: "Nothing is counted twice.", line: 16, declaration: "Spec.Goal2" },
    ],
    subGoals: [{ number: 1, sentence: "The start is empty.", line: 20, declaration: "Spec.Sub1" }],
    assumptions: [{ number: null, sentence: "one call is handled at a time.", line: 6, declaration: "Spec.Handler.step" }],
    bounds: [{ number: null, sentence: "at most three calls are modelled.", line: 9, declaration: "Spec.maxCalls" }],
    problems: [],
  });
});

test("each keyword line gives the constant and the doc string a gate must find in the compiled Spec", () => {
  assert.deepEqual(expectedDocs(parseSpec(GOOD)), [
    { constant: "Spec.Goal1", doc: "Goal 1: Nothing is lost." },
    { constant: "Spec.Goal2", doc: "Goal 2: Nothing is counted twice." },
    { constant: "Spec.Handler.step", doc: "Assumption: one call is handled at a time." },
    { constant: "Spec.Sub1", doc: "Sub-goal 1: The start is empty." },
    { constant: "Spec.maxCalls", doc: "Bound: at most three calls are modelled." },
  ]);
  // A keyword line with nothing below it names no constant, so it is left out (and is a problem).
  const loose = parseSpec(GOOD.replace("def maxCalls : Nat := 3", "\ndef maxCalls : Nat := 3"));
  assert.equal(loose.problems.length, 1);
  assert.equal(expectedDocs(loose).some((entry) => entry.doc.startsWith("Bound:")), false);
});

test("the scouts' skeleton, following the brief's grammar, parses with no problem", () => {
  const parsed = parseSpec(readFileSync(join(FIXTURES, "bell", "Spec.lean"), "utf8"));
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.goals, [
    { number: 1, sentence: "The bell rings at most once, however many times the press arrives.", line: 48, declaration: "Spec.Goal1" },
    { number: 2, sentence: "The bell never rings if the button was never pressed.", line: 52, declaration: "Spec.Goal2" },
  ]);
  assert.deepEqual(parsed.subGoals.map((entry) => `${entry.number} ${entry.declaration} ${entry.line}`), ["1 Spec.Sub1 60", "2 Spec.Sub2 64", "3 Spec.Sub3 68"]);
  assert.deepEqual(parsed.assumptions, [
    { number: null, sentence: "one call reads and writes the memory in a single step, and calls never overlap.", line: 25, declaration: "Spec.Handler.step" },
    { number: null, sentence: "the wire delivers calls in any order and any number of times.", line: 41, declaration: "Spec.World.calls" },
    { number: null, sentence: "a press arrives only if the button was really pressed.", line: 45, declaration: "Spec.World.genuine" },
  ]);
  assert.deepEqual(parsed.bounds, []);
});

test("a keyword line may sit above a field, a constructor or a def, inside namespaces and sections", () => {
  const parsed = parseSpec(readFileSync(join(FIXTURES, "forms", "Spec.lean"), "utf8"));
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.assumptions.map((entry) => entry.declaration), ["Spec.Arrives.none", "Spec.Arrives.again", "Spec.Fails.refund", "Spec.SignatureSound", "Spec.World.arrives"]);
  assert.deepEqual(parsed.bounds.map((entry) => entry.declaration), ["Spec.Event", "Spec.Limits.maxEvents", "Spec.World.short"]);
  assert.deepEqual(parsed.goals.map((entry) => entry.declaration), ["Spec.Goal1"]);
});

test("the four malformed forms the scouts collected are each refused", () => {
  const bad = `namespace Spec

structure World where
  -- Assumption: written as a line comment, so Lean attaches it to nothing.
  calls : List Call

/-- Goal 1: The sentence is
broken over two lines. -/
def Goal1 (h : Handler) : Prop := True

/-- Goal 3: The number skips two. -/
def Goal3 (h : Handler) : Prop := True

/-- Goal 4: A blank line separates the sentence from its goal. -/

def Goal4 (h : Handler) : Prop := True

end Spec
`;
  assert.deepEqual(parseSpec(bad).problems, [
    'line 4: "Assumption:" is not written as a one-line doc comment "/-- Assumption: <sentence> -/"',
    'line 7: "Goal 1:" is not written as a one-line doc comment "/-- Goal 1: <sentence> -/"',
    'line 14: "Goal 4:" must be directly above "def Goal4 (h : Handler) : Prop :=", both starting the line',
    'line 9: def Goal1 has no "Goal 1:" line directly above it',
    'line 16: def Goal4 has no "Goal 4:" line directly above it',
    '"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 3, 4',
  ]);
});

test("exactly one space inside the delimiters, and nothing after them", () => {
  const line = "/-- Goal 1: Nothing is lost. -/";
  for (const damaged of ["/--Goal 1: Nothing is lost. -/", "/-- Goal 1: Nothing is lost.-/", "/-- Goal 1: Nothing is lost. -/ ", "/-- Goal 1:Nothing is lost. -/", "/-- Goal 01: Nothing is lost. -/", "/- Goal 1: Nothing is lost. -/", "/-! Goal 1: Nothing is lost. -/", "-- Goal 1: Nothing is lost.", "/--  Goal 1: Nothing is lost. -/", "/-- Goal 1: -/"]) {
    const problems = problemsAfter(line, damaged);
    assert.match(problems[0] ?? "", /^line 12: "Goal 0?1:" is not written as a one-line doc comment/, damaged);
  }
  for (const damaged of ["/-- Goal 1:  Nothing is lost. -/", "/-- Goal 1: Nothing is lost.  -/"]) {
    assert.match(problemsAfter(line, damaged)[0] ?? "", /^line 12: the sentence starts or ends with a space/, damaged);
  }
  assert.match(problemsAfter(line, " /-- Goal 1: Nothing is lost. -/")[0] ?? "", /^line 12: "Goal 1:" must be directly above/);
});

test("a sentence that would break out of its comment is refused", () => {
  const line = "/-- Goal 1: Nothing is lost. -/";
  assert.match(problemsAfter(line, "/-- Goal 1: Nothing -/ def x := 1 /- is lost. -/")[0] ?? "", /^line 12: the sentence holds a Lean comment delimiter/);
  assert.match(problemsAfter(line, "/-- Goal 1: Nothing /- is -/ lost. -/")[0] ?? "", /^line 12: the sentence holds a Lean comment delimiter/);
  assert.match(problemsAfter(line, "/-- Goal 1: Nothing\tis lost. -/")[0] ?? "", /^line 12: the sentence holds a tab/);
});

test("a look-alike that is not a keyword leaves its goal without a line", () => {
  for (const lookalike of ["/-- Goal 1 : Nothing is lost. -/", "/-- goal 1: Nothing is lost. -/", "/-- Goal one: Nothing is lost. -/", "/-- GOAL 1: Nothing is lost. -/"]) {
    const problems = problemsAfter("/-- Goal 1: Nothing is lost. -/", lookalike);
    assert.deepEqual(problems, ['line 13: def Goal1 has no "Goal 1:" line directly above it', '"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 2'], lookalike);
  }
});

test("the keywords appear nowhere else in the file", () => {
  assert.deepEqual(problemsAfter("namespace Spec\n", "-- Goal 1: an old note\nnamespace Spec\n"), ['line 1: "Goal 1:" is not written as a one-line doc comment "/-- Goal 1: <sentence> -/"']);
  assert.deepEqual(problemsAfter("namespace Spec\n", "/-!\nAssumption: none worth naming.\n-/\nnamespace Spec\n"), ['line 2: "Assumption:" is not written as a one-line doc comment "/-- Assumption: <sentence> -/"']);
  assert.deepEqual(problemsAfter("  True\n\nend Spec", '  True\n\ndef note : String := "Bound: none"\n\nend Spec'), ['line 24: "Bound:" is not written as a one-line doc comment "/-- Bound: <sentence> -/"']);
  assert.deepEqual(problemsAfter("/-- Goal 1: Nothing is lost. -/", "/-- Goal 1: Sub-goal 1: Nothing is lost. -/"), ["line 12: the line holds more than one keyword (Goal 1: Sub-goal 1:)", 'line 13: def Goal1 has no "Goal 1:" line directly above it', '"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 2']);
  assert.match(problemsAfter("/-- Sub-goal 1: The start is empty. -/", "/-- Sub-Goal 1: The start is empty. -/")[0] ?? "", /^line 20: "Goal 1:" is not written as a one-line doc comment/);
});

test("numbers run 1, 2, 3 with no gap, no repeat and in order", () => {
  assert.deepEqual(problemsAfter("/-- Goal 2: Nothing is counted twice. -/\ndef Goal2", "/-- Goal 3: Nothing is counted twice. -/\ndef Goal3"), ['"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 1, 3']);
  assert.deepEqual(problemsAfter("/-- Goal 2: Nothing is counted twice. -/\ndef Goal2", "/-- Goal 1: Nothing is counted twice. -/\ndef Goal1"), ['line 16: "Goal 1:" appears twice (first at line 12)', '"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 1, 1']);
  assert.deepEqual(problemsAfter("/-- Sub-goal 1: The start is empty. -/\ndef Sub1", "/-- Sub-goal 2: The start is empty. -/\ndef Sub2"), ['"Sub-goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 2']);
  const swapped = GOOD.replace("Goal 1: Nothing is lost.", "Goal 9: x").replace("def Goal1", "def Goal9").replace("Goal 2:", "Goal 1:").replace("def Goal2", "def Goal1").replace("Goal 9: x", "Goal 2: x").replace("def Goal9", "def Goal2");
  assert.deepEqual(parseSpec(swapped).problems, ['"Goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 2, 1']);
});

test("a Spec with no goal line is refused", () => {
  assert.deepEqual(parseSpec("namespace Spec\nend Spec\n").problems, ['no "Goal N:" line found']);
  assert.deepEqual(parseSpec("").problems, ['no "Goal N:" line found']);
});

test("a goal line must be directly above its own def, written exactly", () => {
  const header = "def Goal1 (h : Handler) : Prop :=";
  for (const damaged of ["\ndef Goal1 (h : Handler) : Prop :=", "@[reducible]\ndef Goal1 (h : Handler) : Prop :=", "def Goal2 (h : Handler) : Prop :=", "def Goal1 (handler : Handler) : Prop :=", "def Goal1 (h : Handler) (n : Nat) : Prop :=", "def Goal1 {h : Handler} : Prop :=", "theorem Goal1 (h : Handler) : Prop :=", "def Goal1 (h : Handler) : Prop:=", "abbrev Goal1 (h : Handler) : Prop :=", "def Goal10 (h : Handler) : Prop :="]) {
    const problems = problemsAfter(header, damaged);
    assert.equal(problems.some((problem) => problem === 'line 12: "Goal 1:" must be directly above "def Goal1 (h : Handler) : Prop :=", both starting the line'), true, damaged);
  }
  assert.deepEqual(problemsAfter(`${header}\n  True`, `${header} True`), []);
});

test("a def named like a goal must carry its goal line", () => {
  assert.deepEqual(problemsAfter("end Spec", "def Goal3 (h : Handler) : Prop :=\n  True\n\nend Spec"), ['line 24: def Goal3 has no "Goal 3:" line directly above it']);
  assert.deepEqual(problemsAfter("end Spec", "/-- A plain comment. -/\ndef Sub2 (h : Handler) : Prop :=\n  True\n\nend Spec"), ['line 25: def Sub2 has no "Sub-goal 2:" line directly above it']);
  assert.deepEqual(problemsAfter("end Spec", "def Goals (h : Handler) : Prop :=\n  Goal1 h\n\ndef Goal1Helper : Nat := 1\n\nend Spec"), []);
});

test("an assumption line must be directly above a field, a constructor or a def, with the same indentation", () => {
  const expected = 'line 6: "Assumption:" must be directly above a structure field, an inductive constructor or a def, with the same indentation';
  assert.deepEqual(problemsAfter("  /-- Assumption: one call is handled at a time. -/\n", "  /-- Assumption: one call is handled at a time. -/\n\n"), [expected]);
  assert.deepEqual(problemsAfter("  /-- Assumption: one call is handled at a time. -/", "    /-- Assumption: one call is handled at a time. -/"), [expected]);
  assert.deepEqual(problemsAfter("  /-- Assumption: one call is handled at a time. -/", "/-- Assumption: one call is handled at a time. -/"), [expected]);
  assert.deepEqual(problemsAfter("  step : State → Nat → State", "  deriving Repr"), [expected]);
  const loose = "namespace Spec\n\n  /-- Assumption: a field of nothing. -/\n  step : Nat\n\n/-- Goal 1: x -/\ndef Goal1 (h : Handler) : Prop :=\n  True\nend Spec\n";
  assert.deepEqual(parseSpec(loose).problems, ['line 3: "Assumption:" must be directly above a structure field, an inductive constructor or a def, with the same indentation']);
  for (const declaration of ["theorem sound : True := trivial", "structure World where", "axiom sound : True", "instance : Inhabited Nat := ⟨0⟩", "abbrev Limit := 3"]) {
    const problems = problemsAfter("end Spec", `/-- Assumption: the world is kind. -/\n${declaration}\n\nend Spec`);
    assert.deepEqual(problems, ['line 24: "Assumption:" must be directly above a structure field, an inductive constructor or a def, with the same indentation'], declaration);
  }
});

test("a bound line may also sit above an abbrev, a structure or an inductive", () => {
  for (const declaration of ["abbrev Limit := 3", "structure Small where", "inductive Kind where", "def limit : Nat := 3"]) {
    assert.deepEqual(problemsAfter("end Spec", `/-- Bound: the model is small. -/\n${declaration}\n\nend Spec`), [], declaration);
  }
  assert.match(problemsAfter("end Spec", "/-- Bound: the model is small. -/\ntheorem small : True := trivial\n\nend Spec")[0] ?? "", /^line 24: "Bound:" must be directly above/);
});

test("the same assumption or bound sentence twice is refused", () => {
  assert.deepEqual(problemsAfter("end Spec", "/-- Assumption: one call is handled at a time. -/\ndef again : Prop := True\n\nend Spec"), ['line 24: this "Assumption:" sentence repeats line 6']);
  assert.deepEqual(problemsAfter("end Spec", "/-- Bound: at most three calls are modelled. -/\ndef again : Nat := 3\n\nend Spec"), ['line 24: this "Bound:" sentence repeats line 9']);
});

test("carriage returns are a problem, reported once", () => {
  assert.deepEqual(parseSpec(GOOD.replaceAll("\n", "\r\n")).problems, ["the file has carriage returns (line ends must be LF)"]);
});

test("names follow the namespace lines of the text", () => {
  assert.equal(parseSpec(GOOD.replace("namespace Spec\n", "namespace Outer\nnamespace Spec\n").replace("end Spec", "end Spec\nend Outer")).goals[0]?.declaration, "Outer.Spec.Goal1");
  assert.equal(parseSpec(GOOD.replace("namespace Spec\n", "").replace("end Spec\n", "")).goals[0]?.declaration, "Goal1");
  const closedEarly = GOOD.replace("/-- Goal 2:", "end Spec\n\n/-- Goal 2:").replace(/end Spec\n$/, "");
  assert.deepEqual(parseSpec(closedEarly).goals.map((goal) => goal.declaration), ["Spec.Goal1", "Goal2"]);
});

test("what a text parser cannot see: a keyword line inside a block comment or a string looks real", () => {
  // Lean compiles the second Goal1 below, with a doc string that is not the person's sentence.
  // The text parser reads the commented-out pair and finds nothing wrong. This is the reason the
  // gate also compares the doc string of the compiled constant (see tests/lean/component).
  const decoy = `namespace Spec
structure Handler where
  State : Type
/-
/-- Goal 1: Nothing is lost. -/
def Goal1 (h : Handler) : Prop :=
-/
/-- Something else entirely. -/
def Goal1 (h : Handler) : Prop := True
end Spec
`;
  const parsed = parseSpec(decoy);
  assert.deepEqual(parsed.goals, [{ number: 1, sentence: "Nothing is lost.", line: 5, declaration: "Spec.Goal1" }]);
  assert.deepEqual(parsed.problems, ['line 9: def Goal1 has no "Goal 1:" line directly above it']);
  // The check for a bare "def Goal1" line caught that one. An attribute in front is enough to get
  // past it, and then the text parser reports nothing at all.
  const quieter = decoy.replace("def Goal1 (h : Handler) : Prop := True", "@[reducible] def Goal1 (h : Handler) : Prop := True");
  assert.notEqual(quieter, decoy);
  assert.deepEqual(parseSpec(quieter).problems, []);
  assert.deepEqual(parseSpec(quieter).goals, parsed.goals);
});
