// The four ways a read-back record changes, as pure functions: a reading is recorded, the person
// picks, a finding is recorded, the person marks a finding. Nothing here touches a file.
import { compareCodeUnits } from "../util/paths.ts";
import { next, RUN_READ_BACK, RUN_READ_BACK_AGAIN, type Next } from "./direction.ts";
import type { BreakerFinding, FindingMark, GoalReading, ReadBack, Resolution } from "./record-file.ts";
import type { Against } from "./snapshot.ts";

/** The changed record, or why the change is refused and who acts next. */
export type Changed = { readonly ok: true; readonly record: ReadBack } | { readonly ok: false; readonly problem: string; readonly next: Next };

/**
 * The record with `reading` in place of any earlier reading of the same goal. The earlier choice
 * of the person goes with the earlier reading: it was a choice about that text. Readings of goals
 * that `goalIds` no longer lists are dropped.
 */
export function withReading(record: ReadBack, reading: GoalReading, goalIds: readonly number[]): ReadBack {
  const kept = record.goals.filter((entry) => entry.goal !== reading.goal && goalIds.includes(entry.goal));
  const goals = [...kept, reading].sort((a, b) => a.goal - b.goal);
  return { ...record, goals };
}

/**
 * The record with the person's choice on the reading of `goal`. `now` and `sentence` are the
 * hashes and the goal's sentence as the files have them at this moment: the person chooses
 * between a reading and a sentence, so both must be the ones that were compared.
 */
export function withResolution(record: ReadBack, goal: number, resolution: Resolution, now: Against, sentence: string | undefined): Changed {
  const entry = record.goals.find((candidate) => candidate.goal === goal);
  if (entry === undefined) return { ok: false, problem: `goal ${goal} has no reading, so there is nothing to choose between`, next: next("main session", RUN_READ_BACK) };
  if (entry.comparison === "same") return { ok: false, problem: `goal ${goal} was compared as same, so there is no choice to record`, next: next("main session", `records goal ${goal} again with another comparison if the reading differs after all`) };
  // A choice about a reading of another Lean would be carried over to a text nobody chose about.
  if (entry.against.spec !== now.spec) {
    return { ok: false, problem: `the reading of goal ${goal} was made against an older Spec.lean, so a choice about it would be about another Lean`, next: next("main session", RUN_READ_BACK_AGAIN) };
  }
  if (entry.sentence !== sentence) {
    return { ok: false, problem: `goal ${goal} was compared with an earlier sentence, so a choice would be about a comparison that no longer stands`, next: next("main session", `compares the reading with the sentence as it is now and records goal ${goal} again, once the "Goal ${goal}:" comment of Spec.lean says that sentence (status says who acts first)`) };
  }
  const goals = record.goals.map((candidate) => (candidate.goal === goal ? { ...candidate, resolution } : candidate));
  return { ok: true, record: { ...record, goals } };
}

/** The record with one more finding, open. A finding with the same text as an earlier one is refused. */
export function withFinding(record: ReadBack, finding: string, goal: number | null, against: Against): Changed {
  const twin = record.findings.find((entry) => compareCodeUnits(entry.finding, finding) === 0);
  if (twin !== undefined) {
    const direction = twin.status === "open" ? next("person", `marks finding ${twin.id} handled or accepted (resolve --finding ${twin.id})`) : next("main session", "records only a finding that is not in the record yet (status lists them)");
    return { ok: false, problem: `this finding is already recorded as finding ${twin.id} (${twin.status})`, next: direction };
  }
  const added: BreakerFinding = { id: record.findings.length + 1, goal, finding, against, status: "open", by: null };
  return { ok: true, record: { ...record, findings: [...record.findings, added] } };
}

/** The record with finding `id` marked by the person. Marking again replaces the earlier mark. */
export function withFindingMark(record: ReadBack, id: number, status: FindingMark, by: string): Changed {
  if (!record.findings.some((entry) => entry.id === id)) {
    return { ok: false, problem: `there is no finding ${id} (${record.findings.length} recorded)`, next: next("main session", "names a finding that status lists") };
  }
  const findings = record.findings.map((entry) => (entry.id === id ? { ...entry, status, by } : entry));
  return { ok: true, record: { ...record, findings } };
}

/** The first line of a finding that says what it is: the line after `Finding: `, or else the first line. */
export function findingSummary(finding: string): string {
  const lines = finding.split("\n").map((line) => line.trim());
  const marked = lines.find((line) => line.startsWith("Finding: "));
  const summary = marked !== undefined ? marked.slice("Finding: ".length).trim() : (lines.find((line) => line !== "") ?? "");
  return summary.length > 160 ? `${summary.slice(0, 157)}...` : summary;
}
