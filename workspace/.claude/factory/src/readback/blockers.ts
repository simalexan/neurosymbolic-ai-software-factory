// What blocks approval, goal by goal and finding by finding. A pure function of the record and of
// what the component's files say now, so `status` and `freeze` cannot disagree and every case can
// be tested without a file.
//
// CLAIM. `evaluate` gives a line with `next === null` for goal N exactly when
//   - the record holds a reading of goal N, and
//   - that reading was recorded against the Spec.lean that is there now (same SHA-256), and
//   - either it was compared as `same` with the sentence goals.md has now, and carries no choice,
//     or the person chose keep-lean, the sentence of goal N has been rewritten since, and the
//     "Goal N:" comment of Spec.lean says the rewritten sentence word for word.
// tests/readback/blockers.test.ts runs every combination and finds exactly these;
// and for a finding exactly when the person marked it handled or accepted.
//
// The comment matters because the freeze refuses a Spec.lean whose comments do not say goals.md
// word for word. A rewritten sentence the comment does not follow yet is therefore never "clear":
// the writer changes the comment, which changes Spec.lean, which outdates every reading. In the
// usual order of work (check-spec passes before the read-back) keep-lean thus always costs a new
// read-back, and the record then holds the new comparison, not the person's earlier choice.
//
// WHAT IT LEAVES OUT. Whether a comparison is right: `same` is a judgement of whoever proposed it,
// and the record names them. Whether a rewritten sentence says what the Lean says: after
// keep-lean that is the person's word, shown to them once more at approval. Whether a breaker
// ran at all: a breaker that found nothing leaves no trace here.
import { findingSummary } from "./changes.ts";
import { next, RUN_READ_BACK, RUN_READ_BACK_AGAIN, THEN_READ_BACK_AGAIN, withNext, type Next } from "./direction.ts";
import type { BreakerFinding, Comparison, GoalReading, ReadBack } from "./record-file.ts";
import type { Against } from "./snapshot.ts";

/** What a `same` reading says after it: the reading is an aid that may only block, and rows clear a goal (src/rows/). */
export const SAME_CLEARS_NOTHING = "the reading blocks nothing; only rows clear a goal";

export type StatusLine = {
  /** `goal 2`, `finding 1`, or the name of what could not be read. */
  readonly id: string;
  readonly detail: string;
  /** Null when the line blocks nothing; otherwise who acts next, and how. */
  readonly next: Next | null;
};

export type Current = {
  /** The goal ids of factory.json. */
  readonly goalIds: readonly number[];
  /** The sentence of each goal of goals.md, by number. */
  readonly sentences: ReadonlyMap<number, string>;
  /** The sentence each "Goal N:" comment of Spec.lean holds now, by number. */
  readonly specSentences: ReadonlyMap<number, string>;
  readonly against: Against;
};

export function blocked(id: string, detail: string, direction: Next): StatusLine {
  return { id, detail, next: direction };
}

export function clear(id: string, detail: string): StatusLine {
  return { id, detail, next: null };
}

/** `ok <id> <detail>` or `BLOCKED <id> <detail>; next: the <writer|main session|person> <what>`. */
export function renderLine(line: StatusLine): string {
  return line.next === null ? `ok ${line.id} ${line.detail}` : `BLOCKED ${withNext(`${line.id} ${line.detail}`, line.next)}`;
}

const DIFFERENCE: Readonly<Record<Exclude<Comparison, "same">, string>> = {
  narrower: "reads narrower than its sentence",
  different: "reads as a different property from its sentence",
  empty: "reads as empty (true of any code, or of none)",
};

/**
 * Who acts on a goal whose sentence changed after its reading was recorded. While the comment of
 * Spec.lean does not say the new sentence, the writer makes it say it; that changes Spec.lean, so
 * the main session reads back again. When the comment says it already, Spec.lean need not change
 * and the main session compares the reading with the sentence as it is now.
 */
function afterRewrite(goal: number, commentFollows: boolean): Next {
  if (commentFollows) return next("main session", `compares the reading with the sentence as it is now and records goal ${goal} again`);
  return next("writer", `makes the "Goal ${goal}:" comment of Spec.lean say the sentence of goals.md word for word (check-spec shows the difference), ${THEN_READ_BACK_AGAIN}`);
}

function goalLine(goal: number, entry: GoalReading | undefined, sentence: string | undefined, comment: string | undefined, now: Against): StatusLine {
  const id = `goal ${goal}`;
  if (sentence === undefined) return blocked(id, "is listed in factory.json and has no sentence in goals.md", next("writer", "makes factory.json and Spec.lean list exactly the goals of goals.md"));
  if (entry === undefined) return blocked(id, "has no reading", next("main session", RUN_READ_BACK));
  if (entry.against.spec !== now.spec) return blocked(id, "was read against an older Spec.lean", next("main session", RUN_READ_BACK_AGAIN));

  const rewritten = entry.sentence !== sentence;
  const commentFollows = comment === sentence;
  if (entry.comparison === "same") {
    // The strict reader refuses a choice on a reading that is `same`; a record built another way is not trusted to mean anything.
    if (entry.resolution !== null) return blocked(id, "carries a choice although it was compared as same", next("main session", `compares the reading with the sentence as it is now and records goal ${goal} again`));
    if (rewritten) return blocked(id, "was compared with an earlier sentence", afterRewrite(goal, commentFollows));
    // A reading may only block. `same` says the session found no difference; it clears nothing: rows clear a goal (rows.ts check, and the freeze).
    return clear(id, `same (compared by ${entry.comparedBy}): ${SAME_CLEARS_NOTHING}`);
  }

  const difference = DIFFERENCE[entry.comparison];
  if (entry.resolution === null) {
    // The person is asked to pick only between a reading and the sentence it was compared with.
    if (rewritten) return blocked(id, "was compared with an earlier sentence", afterRewrite(goal, commentFollows));
    return blocked(id, `${difference} and no choice is recorded`, next("person", `picks keep-lean, change-lean or change-sentence for goal ${goal} (resolve)`));
  }
  const { choice, by } = entry.resolution;
  const chosen = `${difference}; ${by} chose ${choice}`;
  if (choice === "change-lean") return blocked(id, chosen, next("writer", `changes the Lean of goal ${goal} in Spec.lean, ${THEN_READ_BACK_AGAIN}`));
  if (choice === "change-sentence") {
    if (!rewritten) return blocked(id, chosen, next("person", `rewrites goal ${goal} in goals.md`));
    return blocked(id, `${chosen} and the sentence has been rewritten`, next("writer", `translates the new sentence of goal ${goal} into Spec.lean, ${THEN_READ_BACK_AGAIN}`));
  }
  if (!rewritten) return blocked(id, chosen, next("person", `rewrites goal ${goal} in goals.md so that it says what the Lean says`));
  // keep-lean, and the sentence was rewritten. The freeze also wants the comment to say it.
  if (!commentFollows) return blocked(id, `${chosen} and the sentence has been rewritten`, afterRewrite(goal, false));
  return clear(id, `was compared as ${entry.comparison} with the earlier sentence; ${by} kept the Lean and the sentence has been rewritten since`);
}

function findingLine(finding: BreakerFinding): StatusLine {
  const id = `finding ${finding.id}`;
  const about = finding.goal === null ? "" : ` (goal ${finding.goal})`;
  const summary = findingSummary(finding.finding);
  if (finding.status === "open") return blocked(id, `is open${about}: "${summary}"`, next("person", `marks finding ${finding.id} handled or accepted (resolve --finding ${finding.id})`));
  return clear(id, `${finding.status} by ${finding.by ?? "nobody"}${about}: "${summary}"`);
}

/** One line per goal of the manifest, in order, then one per finding. */
export function evaluate(record: ReadBack, current: Current): StatusLine[] {
  const lines: StatusLine[] = [];
  for (const goal of current.goalIds) {
    lines.push(goalLine(goal, record.goals.find((entry) => entry.goal === goal), current.sentences.get(goal), current.specSentences.get(goal), current.against));
  }
  const extra = [...current.sentences.keys()].filter((goal) => !current.goalIds.includes(goal));
  if (extra.length > 0) {
    lines.push(blocked("goals", `goals.md has ${current.sentences.size} goals and factory.json lists ${current.goalIds.length}`, next("writer", "makes factory.json and Spec.lean list exactly the goals of goals.md")));
  }
  for (const finding of record.findings) lines.push(findingLine(finding));
  return lines;
}

/** Readings the record holds for goals the manifest does not list. They block nothing and allow nothing. */
export function strayReadings(record: ReadBack, goalIds: readonly number[]): number[] {
  return record.goals.map((entry) => entry.goal).filter((goal) => !goalIds.includes(goal));
}
