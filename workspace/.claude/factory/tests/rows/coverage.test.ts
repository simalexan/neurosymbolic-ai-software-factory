// The clearing rule: a goal clears only through rows, or by the person's choice to approve it
// without them; a set of rows that are all forbidden clears nothing; a disagreement with Lean
// blocks until the person chose about that very verdict.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredBy, clearing, clearingProblems, goalWords, isClear, keptLean, nearMiss } from "../../src/rows/coverage.ts";
import type { FrozenRows, Row } from "../../src/rows/record.ts";
import { BELL_ROWS } from "./samples.ts";

const GOALS = [1, 2];

function withRow(rows: FrozenRows, id: number, change: (row: Row) => Row): FrozenRows {
  return { ...rows, rows: rows.rows.map((row) => (row.id === id ? change(row) : row)) };
}

test("the sample clears: per goal a row it forbids and an allowed row one answer away", () => {
  const result = clearing(BELL_ROWS, GOALS);
  assert.equal(isClear(result), true);
  assert.deepEqual(result.goals.map(goalWords), ["1 forbidden by it, rows 2 and 1 on either side of its line", "1 forbidden by it, rows 4 and 3 on either side of its line"]);
  assert.deepEqual(clearingProblems(result), []);
  assert.equal(answeredBy(BELL_ROWS), "the person");
  assert.equal(keptLean(BELL_ROWS), null);
});

test("a lazy set: rows that are all forbidden clear nothing, however many there are", () => {
  const lazy: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.filter((row) => row.lean?.verdict === "forbidden").map((row, i) => ({ ...row, id: i + 1 })), witnesses: [] };
  const result = clearing(lazy, GOALS);
  assert.equal(isClear(result), false);
  assert.deepEqual(clearingProblems(result), ["goal 1 has no allowed row one call or one answer away from a row it forbids", "goal 2 has no allowed row one call or one answer away from a row it forbids"]);
  // And rows that are all allowed show no goal forbids anything.
  const allowedOnly: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.filter((row) => row.lean?.verdict === "allowed").map((row, i) => ({ ...row, id: i + 1 })) };
  assert.deepEqual(clearingProblems(clearing(allowedOnly, GOALS)), ["goal 1 has no row it forbids", "goal 2 has no row it forbids"]);
});

test("every row answered and compared with Lean, and no disagreement left without the person's choice about that verdict", () => {
  assert.deepEqual(clearingProblems(clearing(withRow(BELL_ROWS, 1, (row) => ({ ...row, answer: null, lean: null })), GOALS))[0], "row 1 is not answered");
  assert.deepEqual(clearingProblems(clearing(withRow(BELL_ROWS, 1, (row) => ({ ...row, lean: null })), GOALS))[0], "row 1 was answered and never compared with Lean");
  const disagrees = withRow(BELL_ROWS, 2, (row) => ({ ...row, answer: { says: "allowed", by: "the person", draft: false } }));
  assert.deepEqual(clearingProblems(clearing(disagrees, GOALS))[0], "row 2 was answered against Lean's verdict and the person made no choice about this verdict");
  // keep-lean about this verdict: the row counts as Lean says.
  const kept = withRow(disagrees, 2, (row) => ({ ...row, resolution: { choice: "keep-lean", leanSaid: "forbidden", by: "the person", draft: false } }));
  assert.equal(isClear(clearing(kept, GOALS)), true);
  assert.equal(keptLean(kept), "the Lean was kept after a mismatch on row 2 (keep-lean by the person)");
  // keep-lean about another verdict than Lean's now: a goal changed after the choice is a mismatch again.
  const flipped = withRow(kept, 2, (row) => ({ ...row, lean: { verdict: "allowed", witness: 1 } }));
  assert.match(clearingProblems(clearing(flipped, GOALS)).join("; "), /row 2 was answered against Lean's verdict and the person made no choice about this verdict/);
  // A change still to come blocks.
  const waiting = withRow(disagrees, 2, (row) => ({ ...row, resolution: { choice: "change-lean", leanSaid: "forbidden", by: "the person", draft: false } }));
  assert.equal(clearingProblems(clearing(waiting, GOALS))[0], "row 2 waits for the Lean to change (the person chose change-lean)");
  const rewrite = withRow(disagrees, 2, (row) => ({ ...row, resolution: { choice: "change-sentence", leanSaid: "forbidden", by: "the person", draft: false } }));
  assert.equal(clearingProblems(clearing(rewrite, GOALS))[0], "row 2 waits for the sentence to change (the person chose change-sentence)");
});

test("a goal approved without rows is settled by that choice alone, and the record says by whom", () => {
  const partial: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.filter((row) => row.id <= 2 || row.lean?.verdict === "allowed"), unrowed: [{ goal: 2, by: "the person", draft: false }] };
  const result = clearing(partial, GOALS);
  assert.equal(isClear(result), true);
  assert.deepEqual(result.goals.map(goalWords), ["1 forbidden by it, rows 2 and 1 on either side of its line", "approved without rows by the person"]);
  // A forbidden row of a goal that is approved without rows is a fault of the record.
  const stray: FrozenRows = { ...BELL_ROWS, unrowed: [{ goal: 2, by: "the person", draft: true }] };
  assert.match(clearingProblems(clearing(stray, GOALS)).join("; "), /row 4 is forbidden by a goal that is approved without rows/);
  assert.equal(goalWords(clearing(stray, GOALS).goals[1] ?? { goal: 2, kind: "no-forbidden" }), "approved without rows by the person (an agent's draft, not a person's)");
  // An approval without rows of a goal factory.json does not have.
  assert.deepEqual(clearing({ ...BELL_ROWS, unrowed: [{ goal: 9, by: "p", draft: false }] }, GOALS).strayGoals, [9]);
});

test("the gate counts only rows whose own obligation passed", () => {
  // Row 3 is one call away from row 2 too, so leaving out row 1 alone clears goal 1 still.
  assert.equal(isClear(clearing(BELL_ROWS, GOALS, (row) => row.id !== 1)), true);
  const result = clearing(BELL_ROWS, GOALS, (row) => row.lean?.verdict !== "allowed");
  assert.deepEqual(clearingProblems(result), ["goal 1 has no allowed row one call or one answer away from a row it forbids", "goal 2 has no allowed row one call or one answer away from a row it forbids"]);
});

test("a near miss differs in exactly one call or one answer", () => {
  const [one, two, three] = BELL_ROWS.rows as Row[];
  assert.equal(nearMiss(one as Row, two as Row), true);
  assert.equal(nearMiss(one as Row, three as Row), false);
  assert.equal(nearMiss(one as Row, one as Row), false);
});
