// What a gate concludes from its check lines: the status of each goal, of each wrong version, of
// each answer and of each goal for production's observed step, and the summary checks `goals`,
// `wrong-versions`, `answers` and `observed-goals`. Pure.
//
// The rule, stated once. A theorem counts when its own audit line (`obligation:<id>`) is ok AND
// every check above the summary that is not such a line is ok too. Those other checks are the
// ground the line stands on: an edited goal file, a build the gate did not make, a kernel that
// refused a declaration or a statement declared outside the frozen files each mean that an ok
// line may not say what it seems to. With the ground broken, nothing is called proven or answered.
import type { Check, GoalStatus, Manifest, ModelFile, ObservedStatus, Verdict, VerdictAnswer, WrongVersions } from "../types.ts";
import { answerNoId, answerSlots, answerYesId, decidesId, goalFalseId, goalId, goalRefutedId, observedBrokenId, observedBrokenTheorem, observedGoalId, rowId, wrongId } from "./audit-request.ts";
import { flagNameProblems } from "../rows/check-text.ts";
import { answeredBy, clearing, clearingProblems, goalWords, keptLean } from "../rows/coverage.ts";
import { rowsToProve } from "../rows/gate.ts";
import { effectiveSays, rowedGoals, type FrozenRows } from "../rows/record.ts";
import { rowWords } from "../rows/vocab.ts";
import { count, notRun } from "./detail.ts";

const OBLIGATION = "obligation:";

/** The id of the first failing check that is not the audit line of one theorem, or null when the ground holds. */
export function groundFailure(checks: readonly Check[]): string | null {
  return checks.find((check) => !check.ok && !check.id.startsWith(OBLIGATION))?.id ?? null;
}

/** Whether the auditor checked this obligation's theorem in full and accepted it. An absent optional theorem prints another id and never counts. */
export function obligationPassed(checks: readonly Check[], id: string): boolean {
  return checks.some((check) => check.id === `${OBLIGATION}${id}` && check.ok);
}

function notEstablished(id: string, ground: string): Check {
  return { id, ok: false, detail: `not established: the check ${ground} failed, and no theorem counts on that ground` };
}

export type ProofOutcome = { goals: Verdict["goals"][number][]; wrong: Verdict["wrong"][number][]; checks: Check[] };

/**
 * The proof gate's conclusion. `manifest` and `wrong` are null when the file could not be read;
 * then the `manifest` check has failed and nothing is established.
 *
 * A goal is "proven" when `goal:<id>` passed, "false as written" when `goal-false:<id>` passed,
 * "refuted for this implementation" when `goal-refuted:<id>` passed (Lean checked a history on
 * which the implementation breaks it), otherwise "unproven". A proof beside either of the other
 * two would mean the checked theorems contradict each other; the goal is then reported unproven
 * and `goals` says why. `approved` is what the gate read of the rows in approval.json, for the
 * `rows` check.
 */
export function proofOutcome(manifest: Manifest | null, wrong: WrongVersions | null, checks: readonly Check[], approved: ApprovedRows = { state: "unread" }, dropped: ReadonlyMap<number, string> = new Map(), worldFields: readonly string[] | null = null): ProofOutcome {
  const ground = groundFailure(checks);
  const holds = ground === null;

  const contradicted: number[] = [];
  const goals = (manifest?.goals ?? []).map((goal) => {
    const proven = holds && obligationPassed(checks, goalId(goal.id));
    const shownFalse = holds && obligationPassed(checks, goalFalseId(goal.id));
    // A history Lean checked on which this implementation breaks the goal: red, and said so.
    const refuted = holds && obligationPassed(checks, goalRefutedId(goal.id));
    if (proven && (shownFalse || refuted)) contradicted.push(goal.id);
    const status: GoalStatus = proven && (shownFalse || refuted) ? "unproven" : proven ? "proven" : shownFalse ? "false as written" : refuted ? "refuted for this implementation" : "unproven";
    return { id: goal.id, status };
  });
  const wrongVersions = (wrong?.wrong ?? []).map((entry) => ({ name: entry.name, goal: entry.goal, proven: holds && obligationPassed(checks, wrongId(entry.name)) }));

  if (ground !== null || manifest === null || wrong === null) {
    const because = ground ?? "manifest";
    return { goals, wrong: wrongVersions, checks: [notEstablished("goals", because), notEstablished("wrong-versions", because), notEstablished("rows", because)] };
  }

  const open = goals.filter((goal) => goal.status !== "proven");
  const provenCount = goals.length - open.length;
  const goalsCheck: Check =
    open.length === 0 && goals.length > 0
      ? { id: "goals", ok: true, detail: `${provenCount} of ${count(goals.length, "goal")} proven` }
      : {
          id: "goals",
          ok: false,
          detail:
            goals.length === 0
              ? "factory.json lists no goal"
              : `${provenCount} of ${count(goals.length, "goal")} proven; ${open
                  .map((goal) => (contradicted.includes(goal.id) ? `goal ${goal.id} has a theorem that proves it and one that shows it false or refutes it: the two contradict each other` : `goal ${goal.id} is ${goal.status}`))
                  .join("; ")}`,
        };

  const problems = wrongVersions.filter((entry) => !entry.proven).map((entry) => `wrong version ${entry.name} is not proven to break goal ${entry.goal}`);
  if (manifest.requireWrongVersionPerGoal) {
    for (const goal of manifest.goals) {
      if (!wrongVersions.some((entry) => entry.goal === goal.id && entry.proven)) problems.push(`goal ${goal.id} is broken by no wrong version, and factory.json requires one for every goal`);
    }
  }
  const required = manifest.requireWrongVersionPerGoal ? "every goal is broken by at least one" : "factory.json does not require one for every goal";
  const wrongCheck: Check =
    problems.length > 0
      ? { id: "wrong-versions", ok: false, detail: problems.join("; ") }
      : { id: "wrong-versions", ok: true, detail: wrongVersions.length === 0 ? `no wrong version is listed; ${required}` : `${count(wrongVersions.length, "wrong version")} proven wrong; ${required}` };

  return { goals, wrong: wrongVersions, checks: [goalsCheck, wrongCheck, rowsCheck(manifest, checks, approved, dropped, worldFields)] };
}

/** What the gate read of the rows in approval.json: nothing (the record could not be read, which `approval` reports), or the rows. */
export type ApprovedRows = { readonly state: "unread" } | { readonly state: "rows"; readonly rows: FrozenRows };

/**
 * `rows`: every row frozen with the goals that Lean decided and the answer agrees with is decided
 * again by Lean on this run (`row:<k>`), as the frozen answer says; the check of every goal rows
 * clear is tied to its goal (`decides:<n>`); the clearing rule holds counting only rows whose own
 * obligation passed; and every flag a row shows is a field of Spec's World. A goal changed after
 * the answers were frozen fails here, row by row, with the frozen answer beside what Lean no longer
 * shows. A goal approved without rows is said to be so.
 */
export function rowsCheck(manifest: Manifest, checks: readonly Check[], approved: ApprovedRows, dropped: ReadonlyMap<number, string>, worldFields: readonly string[] | null): Check {
  if (approved.state === "unread") return { id: "rows", ok: false, detail: notRun(["approval"]) };
  const rows = approved.rows;
  const goalIds = manifest.goals.map((entry) => entry.id);
  const rowed = rowedGoals(goalIds, rows);
  const problems: string[] = [];
  for (const goal of rowed) {
    if (!obligationPassed(checks, decidesId(goal))) problems.push(`the check of goal ${goal} is not tied to goal ${goal} (obligation:${decidesId(goal)})`);
  }
  const proven = rowsToProve(manifest, rows);
  for (const { row, prove } of proven) {
    if (obligationPassed(checks, rowId(row.id))) continue;
    const said = row.answer === null ? "nobody" : row.answer.draft ? `${row.answer.by}, an agent's draft,` : row.answer.by;
    const counts = effectiveSays(row) ?? "";
    const what = prove.verdict === "forbidden" ? `forbidden by goal ${prove.goal}` : `allowed up to ${rows.bound} calls`;
    const why = dropped.get(row.id);
    problems.push(`row ${row.id} "${rowWords(row.world, row.calls, row.answers)}": ${said} answered ${row.answer?.says ?? ""} at the freeze${counts !== row.answer?.says ? ` and kept the Lean's ${counts}` : ""}, and Lean no longer shows it ${what}${why === undefined ? "" : ` (${why})`}`);
  }
  const result = clearing(rows, goalIds, (row) => obligationPassed(checks, rowId(row.id)));
  problems.push(...clearingProblems(result));
  const flags = [...new Set(rows.rows.flatMap((row) => row.world.map(([name]) => name)))];
  problems.push(...flagNameProblems(flags, worldFields));
  if (problems.length > 0) return { id: "rows", ok: false, detail: `${count(problems.length, "problem")}: ${problems.join("; ")}` };
  const perGoal = result.goals.map((goal) => `goal ${goal.goal}: ${goalWords(goal)}`).join("; ");
  const kept = keptLean(rows);
  const decided = proven.length === 0 ? "no row is decided by Lean: every goal is approved without rows" : `${proven.length} of ${count(rows.rows.length, "row")} decided again by Lean, each as answered at the freeze (allowed rows up to ${rows.bound} calls)`;
  return { id: "rows", ok: true, detail: `${decided}; ${perGoal}; answered by ${answeredBy(rows)}${kept === null ? "" : `; ${kept}`}` };
}

export type ConnectOutcome = { observed: { goal: number; status: ObservedStatus }[]; checks: Check[] };

/**
 * The connect gate's conclusion, by the same rule. A goal "holds" for production's step as
 * observed when `observed:goal:<n>` passed; it is "broken" when `observed:goal-broken:<n>` passed:
 * Lean checked a history on which production's step, as observed, breaks it, which is a finding
 * about production; it is "unproven" otherwise, and when both passed. `observed-goals` is ok only
 * when every goal holds, so a broken goal turns the connect gate red.
 */
export function connectOutcome(manifest: Manifest | null, checks: readonly Check[]): ConnectOutcome {
  const ground = groundFailure(checks);
  const holds = ground === null;
  const both: number[] = [];
  const observed = (manifest?.goals ?? []).map((goal) => {
    const proven = holds && obligationPassed(checks, observedGoalId(goal.id));
    const broken = holds && obligationPassed(checks, observedBrokenId(goal.id));
    if (proven && broken) both.push(goal.id);
    const status: ObservedStatus = proven && !broken ? "holds" : broken && !proven ? "broken" : "unproven";
    return { goal: goal.id, status };
  });
  if (ground !== null || manifest === null) return { observed, checks: [notEstablished("observed-goals", ground ?? "manifest")] };
  const open = observed.filter((entry) => entry.status !== "holds");
  if (open.length === 0 && observed.length > 0) {
    return { observed, checks: [{ id: "observed-goals", ok: true, detail: `${observed.length} of ${count(observed.length, "goal")} hold for production's step as observed, checked by Lean` }] };
  }
  const reasons = open.map((entry) => {
    if (entry.status === "broken") return `goal ${entry.goal} is broken by production's step as observed: Lean checked a history that breaks it (${observedBrokenTheorem(entry.goal)})`;
    if (both.includes(entry.goal)) return `goal ${entry.goal} has a theorem that it holds and one that it is broken: the two contradict each other`;
    return `goal ${entry.goal} is unproven for production's step as observed`;
  });
  const detail = observed.length === 0 ? "factory.json lists no goal" : `${observed.length - open.length} of ${count(observed.length, "goal")} hold; ${reasons.join("; ")}`;
  return { observed, checks: [{ id: "observed-goals", ok: false, detail }] };
}

export type EvidenceOutcome = { answers: VerdictAnswer[]; checks: Check[] };

function slotName(question: string, without: string | null): string {
  return without === null ? `${question} of the full machine` : `${question} without ${without}`;
}

/**
 * The evidence gate's conclusion. An answer is "no" when exactly `answer-no` passed, "yes" when
 * exactly `answer-yes` passed, otherwise "unchecked" (also when both passed: one question never
 * gets both answers, so two accepted theorems would contradict each other).
 */
export function evidenceOutcome(model: ModelFile | null, checks: readonly Check[]): EvidenceOutcome {
  const ground = groundFailure(checks);
  const holds = ground === null;
  const both: string[] = [];
  const answers = (model === null ? [] : answerSlots(model)).map((slot): VerdictAnswer => {
    const no = holds && obligationPassed(checks, answerNoId(slot.question, slot.without));
    const yes = holds && obligationPassed(checks, answerYesId(slot.question, slot.without));
    if (no && yes) both.push(slotName(slot.question, slot.without));
    return { question: slot.question, without: slot.without, answer: no === yes ? "unchecked" : no ? "no" : "yes" };
  });

  if (ground !== null || model === null) return { answers, checks: [notEstablished("answers", ground ?? "manifest")] };

  const unchecked = answers.filter((entry) => entry.answer === "unchecked");
  if (unchecked.length > 0 || answers.length === 0) {
    const reasons = unchecked.map((entry) => {
      const name = slotName(entry.question, entry.without);
      return both.includes(name) ? `${name} has a checked "no" and a checked "yes": the two contradict each other` : `${name} is unchecked: neither answer_no nor answer_yes passed the audit`;
    });
    return { answers, checks: [{ id: "answers", ok: false, detail: answers.length === 0 ? "model.json asks no question" : `${answers.length - unchecked.length} of ${count(answers.length, "answer")} checked; ${reasons.join("; ")}` }] };
  }
  const no = answers.filter((entry) => entry.answer === "no").length;
  return { answers, checks: [{ id: "answers", ok: true, detail: `${answers.length} of ${count(answers.length, "answer")} checked by Lean: ${no} no, ${answers.length - no} yes` }] };
}
