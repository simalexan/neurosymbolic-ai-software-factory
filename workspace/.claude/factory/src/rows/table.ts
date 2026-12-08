// The table a kit-written driver prints from compiled Lean: for every world of at most `n` calls
// (Check.worlds n) and every list of answers of the same length, whether the world is admitted
// (Check.allowed) and what each goal's check (Check.ok<N>) says. Everything the generator and the
// witness search decide is read off this table, and every row they pick is then proven by Lean
// from Check's theorems: the table is the tool's guidance, never a verdict. It is held in memory
// and never written to a file.
import { lastPart, parseNames, parseWorld, type World } from "./vocab.ts";

export type TableWorld = World & { readonly index: number; readonly allowed: boolean };

export type Table = {
  readonly calls: readonly string[];
  readonly responses: readonly string[];
  /** The goals whose checks the driver ran, in order. */
  readonly goals: readonly number[];
  readonly bound: number;
  readonly worlds: readonly TableWorld[];
  /** For `key(calls, answers)`: per goal (in `goals` order) the first admitted world with those calls whose check fails, or -1. */
  readonly fails: ReadonlyMap<string, readonly number[]>;
};

export function key(calls: readonly string[], answers: readonly string[]): string {
  return `${calls.map(lastPart).join(",")}|${answers.map(lastPart).join(",")}`;
}

/** The driver: prints the calls, the answers, every world up to the bound and, per world, every list of answers with one bit per goal. */
export function tableDriver(goals: readonly number[]): string {
  const bits = goals.map((id) => `if Check.ok${id} w rs then "1" else "0"`).join(", ");
  return [
    "import Spec",
    "import Check",
    "",
    "def vectors {α : Type} (xs : List α) : Nat → List (List α)",
    "  | 0 => [[]]",
    "  | k + 1 => xs.flatMap fun x => (vectors xs k).map fun v => x :: v",
    "",
    "def main (args : List String) : IO Unit := do",
    "  let n := (args.head? >>= String.toNat?).getD 4",
    "  for c in Check.allCalls do IO.println s!\"C\\t{(repr c).pretty 100000}\"",
    "  for r in Check.allResponses do IO.println s!\"R\\t{(repr r).pretty 100000}\"",
    "  for w in Check.worlds n do",
    "    IO.println s!\"W\\t{(repr w).pretty 100000}\\t{if Check.allowed w then 1 else 0}\"",
    "    for rs in vectors Check.allResponses w.calls.length do",
    `      let bits := String.join ([${bits}] : List String)`,
    "      IO.println s!\"V\\t{(repr rs).pretty 100000}\\t{bits}\"",
    "",
  ].join("\n");
}

/** The table, or why the driver's lines cannot be read as one. */
export function parseTable(stdout: string, goals: readonly number[], bound: number): Table | string {
  const calls: string[] = [];
  const responses: string[] = [];
  const worlds: TableWorld[] = [];
  const fails = new Map<string, number[]>();
  let current: TableWorld | null = null;
  for (const raw of stdout.split("\n")) {
    if (raw === "") continue;
    const parts = raw.split("\t");
    const tag = parts[0];
    if (tag === "C" || tag === "R") {
      const name = parts[1] ?? "";
      if (parseNames(`[${name}]`)?.length !== 1 || !name.includes(".")) return `Check.${tag === "C" ? "allCalls" : "allResponses"} holds ${name}, which rows do not support (a constructor that carries no data)`;
      (tag === "C" ? calls : responses).push(name);
    } else if (tag === "W") {
      const world = parseWorld(parts[1] ?? "");
      if (world === null) return `Check.World prints as ${parts[1] ?? ""}, which rows do not support (a structure with a field calls and flags of Bool, Nat or an enumeration)`;
      current = { ...world, index: worlds.length, allowed: parts[2] === "1" };
      worlds.push(current);
    } else if (tag === "V" && current !== null) {
      const answers = parseNames(parts[1] ?? "") ?? [];
      const bits = parts[2] ?? "";
      if (bits.length !== goals.length) return `the driver printed ${bits.length} checks for a history and ${goals.length} were asked for`;
      const k = key(current.calls, answers);
      const entry = fails.get(k) ?? goals.map(() => -1);
      goals.forEach((_, i) => {
        if (current !== null && current.allowed && bits[i] === "0" && entry[i] === -1) entry[i] = current.index;
      });
      fails.set(k, entry);
    }
  }
  if (calls.length === 0 || responses.length === 0) return "Check.allCalls or Check.allResponses is empty";
  return { calls, responses, goals, bound, worlds, fails };
}

/** The goals whose check fails on exactly this history, each with the admitted world it fails in. */
export function failsHere(table: Table, calls: readonly string[], answers: readonly string[]): { goal: number; world: number }[] {
  const entry = table.fails.get(key(calls, answers));
  if (entry === undefined) return [];
  return table.goals.flatMap((goal, i) => ((entry[i] ?? -1) >= 0 ? [{ goal, world: entry[i] ?? -1 }] : []));
}

/** Whether every goal's check passes on this history in every admitted world with these calls. */
export function goodHere(table: Table, calls: readonly string[], answers: readonly string[]): boolean {
  return failsHere(table, calls, answers).length === 0;
}

/** When no part of a row breaks the goal: one more call after which every answer breaks it, in the worlds given (one per answer, in Check.allResponses order). */
export type Next = { readonly call: string; readonly worlds: readonly number[] };
export type Forbidden = { readonly goal: number; readonly prefix: number; readonly world: number; readonly next?: Next };

/**
 * Why a row is forbidden, read off the table: per goal, the length of the shortest part of the row
 * whose history breaks it and the admitted world of that history. The row's own history is
 * preferred, then the shortest part, then one more call. Empty when nothing found breaks a goal.
 */
export function forbiddenBy(table: Table, calls: readonly string[], answers: readonly string[], prefer: number | null = null): Forbidden[] {
  const found: Forbidden[] = [];
  const order = [calls.length, ...Array.from({ length: calls.length }, (_, i) => i)];
  for (const k of order) {
    for (const hit of failsHere(table, calls.slice(0, k), answers.slice(0, k))) {
      if (!found.some((entry) => entry.goal === hit.goal)) found.push({ goal: hit.goal, prefix: k, world: hit.world });
    }
  }
  // One more call after which every answer breaks the goal on its own history.
  if (found.length === 0 && calls.length < table.bound) {
    for (const goal of table.goals) {
      for (const c of table.calls) {
        const worlds = table.responses.map((r) => failsHere(table, [...calls, c], [...answers, r]).find((hit) => hit.goal === goal)?.world ?? -1);
        if (worlds.every((w) => w >= 0)) {
          found.push({ goal, prefix: calls.length, world: -1, next: { call: c, worlds } });
          break;
        }
      }
    }
  }
  if (prefer !== null) found.sort((a, b) => (a.goal === prefer ? -1 : b.goal === prefer ? 1 : 0));
  return found;
}

/** A witness: one answer per history of at most `bound` calls, as a table of states. */
export type Witness = { readonly id: number; readonly table: readonly (readonly [number, string, number, string])[]; readonly sink: readonly [number, string] };

export type Node = { readonly calls: readonly string[]; readonly answer: string; readonly children: Node[] };

/**
 * Searches for an implementation that gives `answers` to `calls` and meets every goal's check on
 * every admitted world of at most `bound` calls: one answer per history, chosen depth first, a
 * history at a time, with the row's own path fixed. A history's check depends only on the answers
 * along its path, so each subtree is searched on its own. Null when there is none, which says only
 * that this search found none.
 */
export function searchWitness(table: Table, calls: readonly string[], answers: readonly string[], budget = 200_000): Node | null {
  let steps = 0;
  const solve = (path: readonly string[], pathAnswers: readonly string[]): Node | null | "out" => {
    const node: Node = { calls: path, answer: pathAnswers[pathAnswers.length - 1] ?? "", children: [] };
    if (path.length === table.bound) return node;
    for (const c of table.calls) {
      const child = [...path, c];
      const onRow = child.length <= calls.length && child.every((call, i) => lastPart(call) === lastPart(calls[i] ?? ""));
      const options = onRow ? [answers[child.length - 1] ?? ""] : table.responses;
      let solved: Node | null = null;
      for (const r of options) {
        steps += 1;
        if (steps > budget) return "out";
        const rs = [...pathAnswers, r];
        if (!goodHere(table, child, rs)) continue;
        const sub = solve(child, rs);
        if (sub === "out") return "out";
        if (sub !== null) {
          solved = sub;
          break;
        }
      }
      if (solved === null) return null;
      node.children.push(solved);
    }
    return node;
  };
  if (!goodHere(table, [], [])) return null;
  const root = solve([], []);
  return root === "out" ? null : root;
}

/** Whether a found witness gives `answers` to `calls`. */
export function witnessGives(root: Node, calls: readonly string[], answers: readonly string[]): boolean {
  let node = root;
  for (let i = 0; i < calls.length; i += 1) {
    const next = node.children.find((child) => lastPart(child.calls[child.calls.length - 1] ?? "") === lastPart(calls[i] ?? ""));
    if (next === undefined || lastPart(next.answer) !== lastPart(answers[i] ?? "")) return false;
    node = next;
  }
  return true;
}

/** The answers a found witness gives to `calls`, or null when its tree does not reach that far. */
export function witnessAnswers(root: Node, calls: readonly string[]): string[] | null {
  const answers: string[] = [];
  let node = root;
  for (const c of calls) {
    const next = node.children.find((child) => child.calls[child.calls.length - 1] === c);
    if (next === undefined) return null;
    answers.push(next.answer);
    node = next;
  }
  return answers;
}

/**
 * The witness as a state table, with equal subtrees merged. The start is state 0; a history past
 * the bound goes to the sink state, which answers the first answer of Check.allResponses forever.
 */
export function witnessTable(root: Node, id: number, responses: readonly string[]): Witness {
  const ids = new Map<string, number>();
  const rows: [number, string, number, string][] = [];
  // A state is a subtree: its children's answers and states. Shared subtrees get one number.
  const number = (node: Node): number => {
    const childIds = node.children.map((child) => [child.calls[child.calls.length - 1] ?? "", number(child), child.answer] as const);
    const signature = childIds.map(([c, s, r]) => `${c}>${s}:${r}`).join(";");
    const known = ids.get(signature);
    if (known !== undefined) return known;
    const fresh = ids.size + 1;
    ids.set(signature, fresh);
    for (const [c, s, r] of childIds) rows.push([fresh, c, s, r]);
    return fresh;
  };
  const start = number(root);
  const renumber = (s: number): number => (s === start ? 0 : s);
  return { id, table: rows.map(([s, c, t, r]) => [renumber(s), c, renumber(t), r] as const), sink: [ids.size + 1, responses[0] ?? ""] };
}
