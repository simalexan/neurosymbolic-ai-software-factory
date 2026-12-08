// The rules of blockers.ts and changes.ts on plain values: the cases a file-based test reaches
// only through an odd order of edits, and the claim that every blocking line names who is next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, renderLine, strayReadings, type Current } from "../../src/readback/blockers.ts";
import { findingSummary, withFinding, withFindingMark, withReading, withResolution } from "../../src/readback/changes.ts";
import { NEXT_PATTERN } from "../../src/readback/direction.ts";
import { CHOICES, COMPARISONS, emptyReadBack, type Choice, type Comparison, type GoalReading, type ReadBack } from "../../src/readback/record-file.ts";

const NOW = { spec: "1".repeat(64), goals: "2".repeat(64), world: "3".repeat(64) };
const OLDER = { ...NOW, spec: "9".repeat(64) };
const SENTENCE = "The bell rings at most once.";
const CURRENT: Current = { goalIds: [1], sentences: new Map([[1, SENTENCE]]), specSentences: new Map([[1, SENTENCE]]), against: NOW };
/** The same files, except that the comment of Spec.lean still holds the earlier sentence. */
const COMMENT_BEHIND: Current = { ...CURRENT, specSentences: new Map([[1, "An earlier sentence."]]) };

function entry(comparison: Comparison, choice: Choice | null, sentence = SENTENCE, against = NOW): GoalReading {
  return { goal: 1, sentence, reading: "A reading.", comparison, comparedBy: "agent", against, resolution: choice === null ? null : { choice, by: "the person" } };
}

function recordOf(...goals: GoalReading[]): ReadBack {
  return { ...emptyReadBack("bell"), goals };
}

function clear(record: ReadBack, current: Current = CURRENT): boolean {
  return evaluate(record, current).every((line) => line.next === null);
}

test("the whole table: which readings clear a goal", () => {
  const clearCases: string[] = [];
  const clearWithCommentBehind: string[] = [];
  for (const comparison of COMPARISONS) {
    for (const choice of [null, ...CHOICES]) {
      if (comparison === "same" && choice !== null) continue;
      for (const rewritten of [false, true]) {
        for (const stale of [false, true]) {
          const record = recordOf(entry(comparison, choice, rewritten ? "An earlier sentence." : SENTENCE, stale ? OLDER : NOW));
          const name = `${comparison}/${choice ?? "none"}/${rewritten ? "rewritten" : "unchanged"}/${stale ? "stale" : "current"}`;
          if (clear(record)) clearCases.push(name);
          if (clear(record, COMMENT_BEHIND)) clearWithCommentBehind.push(name);
        }
      }
    }
  }
  // 52 combinations, and exactly these four clear: `same` against the sentence as it is, or keep-lean with the sentence
  // rewritten and the comment of Spec.lean already saying the new sentence.
  assert.deepEqual(clearCases, ["same/none/unchanged/current", "narrower/keep-lean/rewritten/current", "different/keep-lean/rewritten/current", "empty/keep-lean/rewritten/current"]);
  // While the comment still holds the earlier sentence, a rewritten sentence clears nothing: the freeze would refuse it.
  assert.deepEqual(clearWithCommentBehind, ["same/none/unchanged/current"]);
});

test("every blocking line says who acts next, and it is the writer, the main session or the person", () => {
  let lines = 0;
  for (const comparison of COMPARISONS) {
    for (const choice of [null, ...CHOICES]) {
      if (comparison === "same" && choice !== null) continue;
      for (const sentence of [SENTENCE, "An earlier sentence."]) {
        for (const against of [NOW, OLDER]) {
          for (const line of evaluate(recordOf(entry(comparison, choice, sentence, against)), CURRENT)) {
            lines += 1;
            const text = renderLine(line);
            assert.equal(text.includes("\n"), false);
            if (line.next === null) assert.match(text, /^ok goal 1 /);
            else assert.match(text, NEXT_PATTERN);
            if (line.next !== null) assert.match(text, /^BLOCKED goal 1 /);
          }
        }
      }
    }
  }
  assert.equal(lines, 52);
  assert.match(renderLine(evaluate(emptyReadBack("bell"), CURRENT)[0] ?? { id: "", detail: "", next: null }), NEXT_PATTERN);
});

test("the person is asked to pick only between a reading and the sentence it was compared with", () => {
  const lines = evaluate(recordOf(entry("narrower", null, "An earlier sentence.")), CURRENT).map(renderLine);
  assert.deepEqual(lines, ["BLOCKED goal 1 was compared with an earlier sentence; next: the main session compares the reading with the sentence as it is now and records goal 1 again"]);
  // With the comment of Spec.lean still at the earlier sentence, the writer acts first: the freeze holds goals.md to that comment.
  assert.deepEqual(evaluate(recordOf(entry("narrower", null, "An earlier sentence.")), { ...CURRENT, specSentences: new Map([[1, "An earlier sentence."]]) }).map(renderLine), [
    'BLOCKED goal 1 was compared with an earlier sentence; next: the writer makes the "Goal 1:" comment of Spec.lean say the sentence of goals.md word for word (check-spec shows the difference), then the main session runs the read-back again (bundle, a fresh reader, save, record)',
  ]);
  // A record that says `same` and carries a choice was not written by the tool, and clears nothing.
  const odd: GoalReading = { ...entry("same", null), resolution: { choice: "keep-lean", by: "the person" } };
  assert.equal(clear(recordOf(odd)), false);
  assert.equal(clear(recordOf({ ...odd, sentence: "An earlier sentence." })), false);
});

test("a reading of a goal the manifest does not list neither blocks nor clears anything", () => {
  const record = recordOf(entry("same", null), { ...entry("narrower", null), goal: 3 });
  assert.deepEqual(strayReadings(record, [1]), [3]);
  assert.equal(clear(record), true);
  // A goal the manifest lists and nobody read is not cleared by a reading filed under another number.
  assert.equal(clear(recordOf({ ...entry("same", null), goal: 3 })), false);
  // Recording any goal drops the stray reading.
  assert.deepEqual(withReading(record, entry("same", null), [1]).goals.map((goal) => goal.goal), [1]);
});

test("goals.md and factory.json must list the same goals", () => {
  const record = recordOf(entry("same", null));
  assert.equal(clear(record, { ...CURRENT, goalIds: [1, 2] }), false);
  assert.equal(clear(record, { ...CURRENT, sentences: new Map([[1, SENTENCE], [2, "Another goal."]]) }), false);
});

test("a new reading replaces the old one and the choice made about it", () => {
  const before = recordOf(entry("narrower", "keep-lean"));
  const after = withReading(before, entry("different", null), [1]);
  assert.deepEqual(after.goals, [entry("different", null)]);
  assert.deepEqual(before.goals, [entry("narrower", "keep-lean")]);
});

test("a choice needs a reading that differs and that is of the Lean as it is", () => {
  const pickAgainst = (record: ReadBack, sentence: string | undefined): boolean => withResolution(record, 1, { choice: "keep-lean", by: "the person" }, NOW, sentence).ok;
  const pick = (record: ReadBack): boolean => pickAgainst(record, SENTENCE);
  assert.equal(pick(emptyReadBack("bell")), false);
  assert.equal(pick(recordOf(entry("same", null))), false);
  assert.equal(pick(recordOf(entry("narrower", null, SENTENCE, OLDER))), false);
  // The sentence was rewritten after the comparison, or is gone: the comparison no longer stands.
  assert.equal(pickAgainst(recordOf(entry("narrower", null)), "A rewritten sentence."), false);
  assert.equal(pickAgainst(recordOf(entry("narrower", null)), undefined), false);
  assert.equal(pick(recordOf(entry("narrower", null))), true);
  // The person may change their mind.
  const changed = withResolution(recordOf(entry("narrower", "keep-lean")), 1, { choice: "change-lean", by: "the person" }, NOW, SENTENCE);
  assert.deepEqual(changed.ok && changed.record.goals[0]?.resolution, { choice: "change-lean", by: "the person" });
});

test("findings are numbered in order, stay open until marked, and are stored once", () => {
  const one = withFinding(emptyReadBack("bell"), "Finding: nothing has to ring.", null, NOW);
  assert.equal(one.ok, true);
  if (!one.ok) return;
  const two = withFinding(one.record, "Finding: two ids collide.", 1, NOW);
  assert.equal(two.ok, true);
  if (!two.ok) return;
  assert.deepEqual(two.record.findings.map((finding) => [finding.id, finding.goal, finding.status, finding.by]), [[1, null, "open", null], [2, 1, "open", null]]);
  assert.equal(withFinding(two.record, "Finding: two ids collide.", null, NOW).ok, false);
  assert.equal(clear({ ...two.record, goals: [entry("same", null)] }), false);

  const marked = withFindingMark(two.record, 2, "handled", "the person");
  assert.deepEqual(marked.ok && marked.record.findings.map((finding) => [finding.id, finding.status, finding.by]), [[1, "open", null], [2, "handled", "the person"]]);
  assert.equal(withFindingMark(two.record, 3, "accepted", "the person").ok, false);
  const both = marked.ok ? withFindingMark(marked.record, 1, "accepted", "the person") : marked;
  assert.equal(both.ok && clear({ ...both.record, goals: [entry("same", null)] }), true);
});

test("a finding is named by its `Finding:` line, or else by its first line, cut to one short line", () => {
  assert.equal(findingSummary("/-\nFinding: An implementation that does nothing meets every goal.\nKind: do-nothing-passes\n-/\nimport Spec"), "An implementation that does nothing meets every goal.");
  assert.equal(findingSummary("Two ids collide.\nMore."), "Two ids collide.");
  assert.equal(findingSummary(`Finding: ${"x".repeat(400)}`).length, 160);
});
