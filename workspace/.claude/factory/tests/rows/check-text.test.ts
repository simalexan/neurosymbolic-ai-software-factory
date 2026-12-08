// What the rows tools read from the text of Check.lean and Spec.lean: which goals have a check,
// and whether the flags a person reads are named after the fields of Spec's World.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkedGoalsOfText, flagNameProblems, specWorldFieldsOfText } from "../../src/rows/check-text.ts";
import { stripComments } from "../../src/scan/strip-comments.ts";
import { TEMPLATE_DIR } from "../../src/scaffold/templates.ts";

const TEMPLATE_CHECK = readFileSync(join(TEMPLATE_DIR, "Check.lean"), "utf8");
const TEMPLATE_SPEC = readFileSync(join(TEMPLATE_DIR, "Spec.lean"), "utf8");

test("the goals Check.lean has a check for: `def ok<N>` in namespace Check, or `def Check.ok<N>`", () => {
  assert.deepEqual(checkedGoalsOfText(stripComments(TEMPLATE_CHECK)), [1, 2]);
  assert.deepEqual(checkedGoalsOfText("namespace Check\ndef ok2 (w : World) := true\nabbrev ok1 := 1\nend Check\n"), [1, 2]);
  assert.deepEqual(checkedGoalsOfText("def Check.ok3 := true\nnamespace Other\ndef ok4 := 1\nend Other\n"), [3]);
  // A check outside the namespace, and one in a comment, is no check.
  assert.deepEqual(checkedGoalsOfText("def ok1 := true\n"), []);
  assert.deepEqual(checkedGoalsOfText(stripComments("namespace Check\n-- def ok1 := true\n/- def ok2 := true -/\nend Check\n")), []);
  assert.deepEqual(checkedGoalsOfText("namespace Check\ndef okAll := true\ndef ok0 := true\nend Check\n"), []);
});

test("the fields of Spec's World, and a flag of Check.World that is not one of them", () => {
  assert.deepEqual(specWorldFieldsOfText(stripComments(TEMPLATE_SPEC)), ["calls", "pressed", "genuine"]);
  assert.equal(specWorldFieldsOfText("structure Other where\n  x : Nat\n"), null);
  assert.deepEqual(flagNameProblems(["pressed"], ["calls", "pressed", "genuine"]), []);
  assert.deepEqual(flagNameProblems(["wasPressed"], ["calls", "pressed"]), ["the flag wasPressed of Check.World is not a field of Spec's World (calls, pressed)"]);
  assert.deepEqual(flagNameProblems(["pressed"], null), ["the flag pressed of Check.World names no field: Spec.lean declares no structure World"]);
  assert.deepEqual(flagNameProblems([], null), []);
});
