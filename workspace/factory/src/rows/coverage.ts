// THE CLEARING RULE, read off rows and their hints. Pure. One function, three readers: `rows.ts
// check` and the freeze (on hints Lean has just checked), the gate's `approval` check (on the
// record, taken at its word) and the gate's `rows` check (counting only rows whose own obligation
// passed on this run).
//
// A goal rows clear is clear when, among the rows whose verdict Lean decided and whose answer
// agrees with it (a person who kept the Lean after a mismatch agrees by that choice):
//   - at least one is forbidden by that goal (Lean: Forbids … Spec.GoalN);
//   - at least one allowed row (Lean: AllowedUpTo, a witness up to the bound) differs from one of
//     those in exactly one call or one answer;
// and no answered row disagrees with Lean without the person's choice. A goal the person approved
// without rows (`rows.ts resolve --goal N --choice without-rows`) is clear on that word alone, and
// the record, the gate's `rows` line and the report say so. The fourth part of the rule, that every
// behaviour of one call Lean decides is answered, needs the driver's table: `rows.ts check` and the
// freeze hold it (src/rows/check.ts); the gate does not run the driver.
//
// Why that minimum. A forbidden row shows the goal forbids something the person also forbids: with
// none, the goal may be true of any code. The allowed near miss shows where the goal draws its line
// and that the line is where the person draws it, and its witness shows that some implementation
// meets every goal rows clear up to the bound: with none, the goals may be false for any code. A set
// of rows that are all forbidden passes neither test, however many there are.
import { effectiveSays, rowedGoals, type FrozenRows, type Row } from "./record.ts";
import { flagWords, lastPart } from "./vocab.ts";

/** Rows that differ in exactly one call or one answer. */
export function nearMiss(a: Row, b: Row): boolean {
  if (a.calls.length !== b.calls.length) return false;
  let differences = 0;
  a.calls.forEach((c, i) => {
    if (lastPart(c) !== lastPart(b.calls[i] ?? "")) differences += 1;
    if (lastPart(a.answers[i] ?? "") !== lastPart(b.answers[i] ?? "")) differences += 1;
  });
  return differences === 1;
}

/** Whether two rows have the same calls (so a near miss of the two differs in an answer). */
export function sameCalls(a: Row, b: Row): boolean {
  return a.calls.length === b.calls.length && a.calls.every((c, i) => lastPart(c) === lastPart(b.calls[i] ?? ""));
}

export type RowProblem = {
  readonly row: Row;
  readonly kind: "unanswered" | "uncompared" | "disagrees" | "change-lean" | "change-sentence" | "not-rowed" | "no-such-goal";
};

export type GoalClearing =
  | { readonly goal: number; readonly kind: "without-rows"; readonly by: string; readonly draft: boolean }
  | { readonly goal: number; readonly kind: "clear"; readonly forbidden: number; readonly allowed: number; readonly pair: readonly [Row, Row] }
  | { readonly goal: number; readonly kind: "no-forbidden" }
  | { readonly goal: number; readonly kind: "no-near-miss"; readonly forbidden: number };

export type Clearing = {
  readonly rowProblems: readonly RowProblem[];
  readonly goals: readonly GoalClearing[];
  /** Goals the record approves without rows that factory.json does not have. */
  readonly strayGoals: readonly number[];
  /** The rows that agree with Lean, keep-lean included, and count. */
  readonly agreeing: readonly Row[];
};

/** Whether a goal is settled: cleared through rows, or approved without them. */
export function settled(goal: GoalClearing): boolean {
  return goal.kind === "clear" || goal.kind === "without-rows";
}

export function isClear(clearing: Clearing): boolean {
  return clearing.rowProblems.length === 0 && clearing.strayGoals.length === 0 && clearing.goals.every(settled);
}

/**
 * The clearing rule on `rows` for the goals `goalIds` of factory.json. `counted` says which rows
 * may count towards a goal: every row when the hints are taken at their word, only the rows whose
 * obligation passed in the gate.
 */
export function clearing(rows: FrozenRows, goalIds: readonly number[], counted: (row: Row) => boolean = () => true): Clearing {
  const rowed = rowedGoals(goalIds, rows);
  const rowProblems: RowProblem[] = [];
  const agreeing: Row[] = [];
  for (const row of rows.rows) {
    if (row.answer === null) rowProblems.push({ row, kind: "unanswered" });
    else if (row.lean === null) rowProblems.push({ row, kind: "uncompared" });
    else if (row.lean.verdict === "undecided") continue;
    else if (row.lean.verdict === "forbidden" && !goalIds.includes(row.lean.goal)) rowProblems.push({ row, kind: "no-such-goal" });
    else if (row.lean.verdict === "forbidden" && !rowed.includes(row.lean.goal)) rowProblems.push({ row, kind: "not-rowed" });
    else if (effectiveSays(row) === row.lean.verdict) {
      if (counted(row)) agreeing.push(row);
    } else if (row.resolution === null || row.resolution.choice === "keep-lean" || row.resolution.leanSaid !== row.lean.verdict) rowProblems.push({ row, kind: "disagrees" });
    else rowProblems.push({ row, kind: row.resolution.choice });
  }
  const goals: GoalClearing[] = goalIds.map((goal) => {
    const unrowed = rows.unrowed.find((entry) => entry.goal === goal);
    if (unrowed !== undefined) return { goal, kind: "without-rows", by: unrowed.by, draft: unrowed.draft };
    const forbidden = agreeing.filter((row) => row.lean?.verdict === "forbidden" && row.lean.goal === goal);
    const allowed = agreeing.filter((row) => row.lean?.verdict === "allowed");
    if (forbidden.length === 0) return { goal, kind: "no-forbidden" };
    // The plainest boundary first: the same world, then the same calls (the two differ in one answer).
    const sameWorld = (a: Row, b: Row): number => Number(flagWords(a.world) === flagWords(b.world));
    const pairs = forbidden.flatMap((row) => allowed.filter((other) => nearMiss(row, other)).map((other) => [row, other] as const));
    pairs.sort((a, b) => sameWorld(b[0], b[1]) - sameWorld(a[0], a[1]) || Number(sameCalls(b[0], b[1])) - Number(sameCalls(a[0], a[1])) || a[0].id - b[0].id || a[1].id - b[1].id);
    const pair = pairs[0];
    if (pair === undefined) return { goal, kind: "no-near-miss", forbidden: forbidden.length };
    return { goal, kind: "clear", forbidden: forbidden.length, allowed: allowed.length, pair };
  });
  const strayGoals = rows.unrowed.map((entry) => entry.goal).filter((goal) => !goalIds.includes(goal));
  return { rowProblems, goals, strayGoals, agreeing };
}

/** One problem in words, for a record that is read at its word (the approval check). */
export function rowProblemWords(problem: RowProblem): string {
  const k = problem.row.id;
  switch (problem.kind) {
    case "unanswered":
      return `row ${k} is not answered`;
    case "uncompared":
      return `row ${k} was answered and never compared with Lean`;
    case "disagrees":
      return `row ${k} was answered against Lean's verdict and the person made no choice about this verdict`;
    case "change-lean":
      return `row ${k} waits for the Lean to change (the person chose change-lean)`;
    case "change-sentence":
      return `row ${k} waits for the sentence to change (the person chose change-sentence)`;
    case "not-rowed":
      return `row ${k} is forbidden by a goal that is approved without rows`;
    case "no-such-goal":
      return `row ${k} is forbidden by a goal factory.json does not list`;
  }
}

/** Why a goal is not clear, in words, or null when it is settled. */
export function goalProblemWords(goal: GoalClearing): string | null {
  if (goal.kind === "no-forbidden") return `goal ${goal.goal} has no row it forbids`;
  if (goal.kind === "no-near-miss") return `goal ${goal.goal} has no allowed row one call or one answer away from a row it forbids`;
  return null;
}

/** Every problem of the clearing in words, rows first. */
export function clearingProblems(result: Clearing): string[] {
  return [
    ...result.rowProblems.map(rowProblemWords),
    ...result.strayGoals.map((goal) => `goal ${goal} is approved without rows and factory.json has no goal ${goal}`),
    ...result.goals.flatMap((goal) => {
      const words = goalProblemWords(goal);
      return words === null ? [] : [words];
    }),
  ];
}

/** How a settled goal is settled, in words. */
export function goalWords(goal: GoalClearing): string {
  if (goal.kind === "without-rows") return `approved without rows by ${goal.by}${goal.draft ? " (an agent's draft, not a person's)" : ""}`;
  if (goal.kind === "clear") return `${goal.forbidden} forbidden by it, rows ${goal.pair[0].id} and ${goal.pair[1].id} on either side of its line`;
  return goalProblemWords(goal) ?? "";
}

/** Who answered, in one phrase: the names, and how many answers are an agent's draft. */
export function answeredBy(rows: FrozenRows): string {
  const names = [...new Set(rows.rows.flatMap((row) => (row.answer === null ? [] : [row.answer.by])))];
  const drafts = rows.rows.filter((row) => row.answer?.draft === true).length;
  const who = names.length === 0 ? "nobody" : names.join("; ");
  return `${who}${drafts > 0 ? ` (${drafts} of ${rows.rows.length} answers are an agent's draft, not a person's)` : ""}`;
}

/** The rows on which the person kept the Lean after a mismatch, in words, or null when there are none. */
export function keptLean(rows: FrozenRows): string | null {
  const kept = rows.rows.filter((row) => row.resolution?.choice === "keep-lean");
  if (kept.length === 0) return null;
  const by = [...new Set(kept.map((row) => `${row.resolution?.by ?? ""}${row.resolution?.draft === true ? " (an agent's draft)" : ""}`))].join("; ");
  return `the Lean was kept after a mismatch on ${kept.length === 1 ? "row" : "rows"} ${kept.map((row) => row.id).join(", ")} (keep-lean by ${by})`;
}
