// The leak check is what the promise "the reader never sees the person's wording" rests on, so it
// is tested on its own, on text, before any file is involved.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findLeaks, type Wording } from "../../src/readback/leak.ts";

const SENTENCE = "The bell rings at most once, however many times the press arrives.";
const WORDINGS: readonly Wording[] = [
  { source: "goals.md line 1", sentence: SENTENCE },
  { source: "world.md line 2", sentence: "a press arrives only if the button was really pressed." },
  { source: "world.md line 3", sentence: "No repeats." },
];

function sources(text: string): string[] {
  return findLeaks(text, WORDINGS).map((leak) => `${leak.line}:${leak.kind}:${leak.source}`);
}

test("clean Lean has no leak", () => {
  const lean = ["namespace Spec", "def Goal1 (h : Handler) : Prop :=", "  ∀ w : World, h.rings w.calls ≤ 1", "end Spec", ""].join("\n");
  assert.deepEqual(findLeaks(lean, WORDINGS), []);
});

test("a sentence that survives word for word is found, with its line", () => {
  const lean = `def a := 1\ndef note : String := "${SENTENCE}"\n`;
  assert.deepEqual(sources(lean), ["2:sentence:goals.md line 1"]);
});

test("a sentence spelled as one name is found: camel case, underscores, guillemets", () => {
  assert.deepEqual(sources("def theBellRingsAtMostOnceHoweverManyTimesThePressArrives := 1\n"), ["1:sentence:goals.md line 1"]);
  assert.deepEqual(sources("\n\ndef the_bell_rings_at_most_once_however_many_times_the_press_arrives := 1\n"), ["3:sentence:goals.md line 1"]);
  assert.deepEqual(sources("theorem «THE BELL RINGS AT MOST ONCE; however many times the press arrives» : True := trivial\n"), ["1:sentence:goals.md line 1"]);
});

test("a sentence cut into string pieces over several lines is found at its first line", () => {
  const lean = ['def note : String :=', '  "The bell rings at most once, " ++', '  "however many times the press arrives."', ""].join("\n");
  assert.deepEqual(sources(lean), ["2:sentence:goals.md line 1"]);
});

test("a short sentence is found only word for word, so that a name cannot collide with it", () => {
  assert.deepEqual(sources('def s := "No repeats."\n'), ["1:sentence:world.md line 3"]);
  // Two folded words are too little to tell a leak from an honest name.
  assert.deepEqual(sources("def noRepeats (calls : List Call) : Prop := calls.Nodup\n"), []);
});

test("each of the four keywords is found wherever it stands", () => {
  assert.deepEqual(sources('def a := "Goal 12: x"\n'), ["1:keyword:Goal 12:"]);
  assert.deepEqual(sources('def a := "Sub-goal 3: x"\n'), ["1:keyword:Sub-goal 3:"]);
  assert.deepEqual(sources("\ndef «Assumption: the wire» := 1\n"), ["2:keyword:Assumption:"]);
  assert.deepEqual(sources("structure S where\n  x : Nat -- Bound: at most two\n"), ["2:keyword:Bound:"]);
});

test("words that only look like a keyword are not one", () => {
  assert.deepEqual(sources("def Goal1 (h : Handler) : Prop := True\ndef Bound : Nat := 2\ndef Goals (h : Handler) : Prop := Goal1 h\n"), []);
});

test("half a sentence is not found: the check is about whole sentences, and says so", () => {
  assert.deepEqual(sources('def s := "The bell rings at most once"\n'), []);
});

test("every sentence that survives is reported, in the order of the text", () => {
  const lean = ['def a := "a press arrives only if the button was really pressed."', `def b := "${SENTENCE}"`, ""].join("\n");
  assert.deepEqual(sources(lean), ["1:sentence:world.md line 2", "2:sentence:goals.md line 1"]);
});
