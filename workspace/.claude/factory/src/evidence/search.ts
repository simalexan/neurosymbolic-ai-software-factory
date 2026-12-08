// The search: every state a machine can reach, breadth first.
//
// CLAIM (tested, not proven). For a model whose `step` is total and deterministic and whose `key`
// is canonical, `explore` lists each reachable state once, numbered in order of discovery: the
// start state is 0, states are expanded in number order and events are tried in their listed order.
// The same model therefore gives the same list on every run. States are discovered in order of
// distance from the start, so the first bad state in the list is a nearest one.
//
// Nothing downstream relies on this claim. Lean checks the list that comes out of it.
import type { Model } from "./model.ts";
import { SwitchSet } from "./switch-set.ts";

/** Lean checks every listed state, and the library's measurements stop near this size. */
export const DEFAULT_MAX_STATES = 20_000;

export type Exploration<S> = {
  /** The states in order of discovery; index 0 is the start state. */
  readonly states: readonly S[];
  /** For each expanded state, for each event in order, the index of the state it leads to. When `complete`, every state is expanded. */
  readonly succ: readonly (readonly number[])[];
  /** How each state was first reached: from which state, by which event (an index into the model's events). Null for the start state. */
  readonly parent: readonly (Arrival | null)[];
  /** False when the search stopped at the limit. `states` is then the beginning of the full list. */
  readonly complete: boolean;
};

export type Arrival = { readonly from: number; readonly event: number };

/** One line of a "no" certificate: a state and, per event, the index of its successor. */
export type Row<S> = { readonly state: S; readonly succ: readonly number[] };

/** One step of a "yes" certificate: an event (an index into the model's events) and the state it leads to. */
export type Step<S> = { readonly event: number; readonly state: S };

export type Finding<S> =
  | { readonly answer: "no"; readonly rows: readonly Row<S>[] }
  | { readonly answer: "yes"; readonly steps: readonly Step<S>[] }
  /** The search stopped at the limit and no listed state is bad: the tool has no answer. */
  | { readonly answer: "unknown"; readonly listed: number };

/** A listed state must not change after it is listed. Freezing turns a step that edits its argument into an error at the edit. */
function deepFreeze(value: unknown): void {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const item of Object.values(value)) deepFreeze(item);
}

function keyOf<S, E>(model: Model<S, E>, state: S): string {
  const key: unknown = model.key(state);
  if (typeof key !== "string") throw new TypeError("key must return a string");
  return key;
}

/**
 * The reachable states of the machine with the switches in `off` removed. Stops before listing
 * more than `maxStates` states; the result then says `complete: false`.
 */
export function explore<S, E>(model: Model<S, E>, off: readonly string[], maxStates: number = DEFAULT_MAX_STATES): Exploration<S> {
  if (!Number.isSafeInteger(maxStates) || maxStates < 1) throw new RangeError("the state limit must be a whole number from 1 up");
  const removed = new SwitchSet(model.switches, off);
  const index = new Map<string, number>();
  const states: S[] = [];
  const succ: number[][] = [];
  const parent: (Arrival | null)[] = [];

  const list = (state: S, key: string, arrival: Arrival | null): number => {
    deepFreeze(state);
    index.set(key, states.length);
    states.push(state);
    parent.push(arrival);
    return states.length - 1;
  };

  list(model.init, keyOf(model, model.init), null);
  for (let i = 0; i < states.length; i += 1) {
    const state = states[i] as S;
    const row: number[] = [];
    for (let k = 0; k < model.events.length; k += 1) {
      const next = model.step(state, model.events[k] as E, removed);
      if (next === undefined) throw new TypeError("step returned nothing: it must return the next state for every state and event");
      const key = keyOf(model, next);
      let j = index.get(key);
      if (j === undefined) {
        if (states.length >= maxStates) return { states, succ, parent, complete: false };
        j = list(next, key, { from: i, event: k });
      }
      row.push(j);
    }
    succ.push(row);
  }
  return { states, succ, parent, complete: true };
}

/**
 * The answer to one question, read off an exploration. "Yes" when a listed state is bad: the
 * steps lead from the start state to the first such state, along the way it was first reached.
 * "No" when the list is complete and holds no bad state. Otherwise the tool has no answer.
 */
export function decide<S>(found: Exploration<S>, bad: (state: S) => boolean): Finding<S> {
  const hit = found.states.findIndex((state) => {
    const verdict: unknown = bad(state);
    if (typeof verdict !== "boolean") throw new TypeError("a bad-state predicate must return true or false");
    return verdict;
  });
  if (hit >= 0) {
    const steps: Step<S>[] = [];
    for (let i = hit; i > 0; ) {
      const arrival = found.parent[i];
      if (arrival === null || arrival === undefined) throw new Error("the search lost the way to a listed state");
      steps.unshift({ event: arrival.event, state: found.states[i] as S });
      i = arrival.from;
    }
    return { answer: "yes", steps };
  }
  if (!found.complete) return { answer: "unknown", listed: found.states.length };
  return { answer: "no", rows: found.states.map((state, i) => ({ state, succ: found.succ[i] ?? [] })) };
}
