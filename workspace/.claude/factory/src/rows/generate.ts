// Which rows to ask. Read off the driver's table (src/rows/table.ts); every row picked here is
// later proven by Lean or not shown as decided at all. A fixed procedure picks, and it never
// decides a row: the verdict is computed again, by Lean, only once every row is answered.
//
// Per goal, at most `perGoal` rows, in this order:
//   1. the shortest behaviour the goal forbids on its own history;
//   2. a near miss of it, one answer or one call changed, that an implementation meeting every
//      goal can give (a witness exists up to the bound);
//   3. a behaviour that breaks no goal on its own history but whose first calls break this goal:
//      what "an implementation answers each call before it sees the next" adds to the goal;
//   4. the witness's behaviour on longer histories that repeat the goal's call and mix in the
//      others ("however many times", "whatever else arrives");
//   5. a near miss of a row of 4 that the goal forbids.
// And once for the component: every behaviour of one call, each call with each answer, which
// holds the do-nothing behaviour for every choice of the answer that does nothing.
// A row that breaks no goal on any part of it and has no witness is never picked: an
// "allowed" that no implementation can give would train the person to tick everything.
//
// Nothing about why a row was picked leaves this file: the reason is a verdict in other words.
// The rows are handed back in an order that depends on their words only (`blindOrder`), so the
// numbers the record gives them do not tell the person which one was picked as forbidden.
import { createHash } from "node:crypto";
import { forbiddenBy, goodHere, searchWitness, witnessAnswers, witnessGives, type Table } from "./table.ts";

export type Candidate = {
  readonly worldIndex: number;
  readonly calls: readonly string[];
  readonly answers: readonly string[];
  /** The goal it was picked for, to keep to the per-goal cap; null for the one-call rows. Never written down. */
  readonly forGoal: number | null;
};

type Plain = { readonly worldIndex: number; readonly calls: readonly string[]; readonly answers: readonly string[] };

function vectors(items: readonly string[], k: number): string[][] {
  if (k === 0) return [[]];
  return vectors(items, k - 1).flatMap((v) => items.map((r) => [...v, r]));
}

function flagsOf(table: Table, index: number): string {
  return JSON.stringify(table.worlds[index]?.flags ?? []);
}

function sameRow(a: Plain, b: Plain, table: Table): boolean {
  return flagsOf(table, a.worldIndex) === flagsOf(table, b.worldIndex) && a.calls.join(",") === b.calls.join(",") && a.answers.join(",") === b.answers.join(",");
}

/** An admitted world with these calls, preferring the given flags. -1 when there is none. */
function worldFor(table: Table, calls: readonly string[], preferFlags: string | null): number {
  const matching = table.worlds.filter((w) => w.allowed && w.calls.join(",") === calls.join(","));
  const preferred = matching.find((w) => JSON.stringify(w.flags) === preferFlags);
  return (preferred ?? matching[0])?.index ?? -1;
}

export type Generation = { readonly rows: readonly Candidate[]; readonly goalsWithNone: readonly number[] };

/**
 * The rows to ask, in the order they were picked, without the `existing` ones: the picks depend on
 * the table alone, so rows already asked are not asked again.
 * `goalsWithNone`: goals for which no behaviour of at most `longest` calls breaks the check on its
 * own history, so that no forbidden row was found for them.
 */
export function generate(table: Table, perGoal: number, longest: number, existing: readonly Plain[]): Generation {
  const picked: Candidate[] = [];
  const goalsWithNone: number[] = [];
  const L = Math.min(longest, table.bound);
  const allowedCache = new Map<string, boolean>();
  const isAllowed = (calls: readonly string[], answers: readonly string[]): boolean => {
    const k = `${calls.join(",")}|${answers.join(",")}`;
    const known = allowedCache.get(k);
    if (known !== undefined) return known;
    const result = forbiddenBy(table, calls, answers).length === 0 && searchWitness(table, calls, answers) !== null;
    allowedCache.set(k, result);
    return result;
  };
  const add = (candidate: Candidate): boolean => {
    if (candidate.worldIndex < 0) return false;
    if (picked.some((row) => sameRow(row, candidate, table))) return false;
    picked.push(candidate);
    return true;
  };

  // Once for the component: every behaviour of one call.
  for (const c of table.calls) {
    for (const r of table.responses) {
      const hits = forbiddenBy(table, [c], [r]);
      const own = hits[0];
      const world = own !== undefined && own.prefix === 1 && own.next === undefined ? own.world : worldFor(table, [c], null);
      if (hits.length === 0 && !isAllowed([c], [r])) continue;
      add({ worldIndex: world, calls: [c], answers: [r], forGoal: null });
    }
  }

  for (const goal of table.goals) {
    const room = (): boolean => picked.filter((row) => row.forGoal === goal).length < perGoal;
    // 1. Shortest behaviour this goal forbids on its own history; one it alone forbids first.
    let first: Candidate | null = null;
    for (let k = 0; k <= L && first === null; k += 1) {
      const pool: Candidate[] = [];
      for (const cs of vectors(table.calls, k)) {
        for (const rs of vectors(table.responses, k)) {
          const hit = forbiddenBy(table, cs, rs).find((entry) => entry.goal === goal && entry.prefix === k && entry.next === undefined);
          if (hit !== undefined) pool.push({ worldIndex: hit.world, calls: cs, answers: rs, forGoal: goal });
        }
      }
      first = pool.find((candidate) => forbiddenBy(table, candidate.calls, candidate.answers).length === 1) ?? pool[0] ?? null;
    }
    if (first === null) {
      goalsWithNone.push(goal);
      continue;
    }
    // A row the component-wide pass already picked stays, and is counted for this goal.
    const base = first;
    const already = picked.findIndex((row) => sameRow(row, base, table));
    if (already < 0) add(base);
    else picked[already] = { ...(picked[already] as Candidate), forGoal: goal };

    // 2. A near miss of it that an implementation meeting every goal can give.
    const nearMisses = (row: Plain): Candidate[] => {
      const out: Candidate[] = [];
      const flags = flagsOf(table, row.worldIndex);
      row.answers.forEach((_, i) => {
        for (const r of table.responses) {
          if (r === row.answers[i]) continue;
          out.push({ worldIndex: worldFor(table, row.calls, flags), calls: row.calls, answers: row.answers.map((x, j) => (j === i ? r : x)), forGoal: goal });
        }
      });
      row.calls.forEach((_, i) => {
        for (const c of table.calls) {
          if (c === row.calls[i]) continue;
          const cs = row.calls.map((x, j) => (j === i ? c : x));
          out.push({ worldIndex: worldFor(table, cs, flags), calls: cs, answers: row.answers, forGoal: goal });
        }
      });
      return out;
    };
    const allowedNear = nearMisses(base).find((candidate) => candidate.worldIndex >= 0 && isAllowed(candidate.calls, candidate.answers));
    if (allowedNear !== undefined && room()) add(allowedNear);

    // 3. Breaks no goal on its own history, but its first calls break this goal.
    let prefixRow: Candidate | null = null;
    for (let k = 2; k <= L && prefixRow === null; k += 1) {
      search: for (const cs of vectors(table.calls, k)) {
        for (const rs of vectors(table.responses, k)) {
          if (!goodHere(table, cs, rs)) continue;
          const hit = forbiddenBy(table, cs, rs, goal)[0];
          if (hit === undefined || hit.goal !== goal || hit.prefix >= k) continue;
          prefixRow = { worldIndex: worldFor(table, cs, null), calls: cs, answers: rs, forGoal: goal };
          break search;
        }
      }
    }
    if (prefixRow !== null && room()) add(prefixRow);

    // 4. Longer histories that repeat the goal's call and mix in the others, as a witness answers them.
    const c0 = base.calls[base.calls.length - 1] ?? table.calls[0] ?? "";
    const others = table.calls.filter((c) => c !== c0);
    const longer: string[][] = [Array.from({ length: L }, () => c0)];
    for (const o of others) longer.push([o, c0, c0].slice(0, L), [c0, o, c0].slice(0, L));
    const witness = searchWitness(table, [], []);
    for (const cs of longer) {
      if (!room() || witness === null) break;
      const rs = witnessAnswers(witness, cs);
      if (rs === null || !witnessGives(witness, cs, rs)) continue;
      const row: Candidate = { worldIndex: worldFor(table, cs, null), calls: cs, answers: rs, forGoal: goal };
      add(row);
      // 5. A near miss of it that this goal forbids.
      const flipped = nearMisses(row).find((candidate) => {
        const hit = forbiddenBy(table, candidate.calls, candidate.answers)[0];
        return hit?.goal === goal && hit.prefix === candidate.calls.length && hit.next === undefined;
      });
      if (flipped !== undefined && room()) {
        const hit = forbiddenBy(table, flipped.calls, flipped.answers)[0];
        add({ ...flipped, worldIndex: hit?.world ?? flipped.worldIndex });
      }
    }
  }
  // The same goals give the same picks: a row the record holds already is not added again, so a
  // second run on unchanged goals adds nothing, and a run after a goal changed adds what changed.
  return { rows: picked.filter((row) => !existing.some((known) => sameRow(row, known, table))), goalsWithNone };
}

/**
 * The rows in an order fixed by their words alone: sorted by a hash of the component's name and
 * the row's world, calls and answers. Whoever reads the numbers learns nothing of the order the
 * rows were picked in, and the same rows always get the same order.
 */
export function blindOrder<T extends { readonly calls: readonly string[]; readonly answers: readonly string[] }>(component: string, rows: readonly T[], words: (row: T) => string): T[] {
  const hash = (row: T): string => createHash("sha256").update(`${component}\n${words(row)}`).digest("hex");
  return [...rows].map((row) => ({ row, h: hash(row) })).sort((a, b) => (a.h < b.h ? -1 : a.h > b.h ? 1 : 0)).map((entry) => entry.row);
}
