// The tool's check of its own evidence, before anything is written.
//
// It asks of a list what Lean will ask (lean/Factory/Rows.lean, CheckSometimes.lean), with the
// model's TypeScript step in place of Lean's: row 0 is the start state, no listed state is bad,
// every row has one successor per event, and each successor index names the state that step
// leads to. For a trace: every step is what the model computes and the last state is bad.
// It takes nothing from the search but the list itself, so a bug in the search shows here.
//
// WHAT IT CANNOT SEE. A model whose TypeScript step differs from the Lean step passes this check
// and is refused by Lean. A refusal by Lean names only the theorem, so this check exists to name
// the row while the mistake is still the tool's own.
import type { Model } from "./model.ts";
import type { Row, Step } from "./search.ts";
import { SwitchSet } from "./switch-set.ts";

/** `at` is the index of the first failing row of a list, or the number (from 1) of the first failing step of a trace; 0 is the start state. */
export type SelfCheck = { readonly ok: true } | { readonly ok: false; readonly at: number; readonly problem: string };

function fail(at: number, problem: string): SelfCheck {
  return { ok: false, at, problem };
}

/**
 * Whether two states are one state, by the key and by the Lean term. Both are asked: the key is
 * what the search went by, and the term is what Lean will compare.
 */
function sameState<S, E>(model: Model<S, E>, a: S, b: S): boolean {
  return model.key(a) === model.key(b) && model.leanState(a) === model.leanState(b);
}

/** The check of a "no" certificate. The first failing row is named. */
export function checkRows<S, E>(model: Model<S, E>, off: readonly string[], bad: (state: S) => boolean, rows: readonly Row<S>[]): SelfCheck {
  const removed = new SwitchSet(model.switches, off);
  const first = rows[0];
  if (first === undefined) return fail(0, "the list is empty: the start state is not on it");
  if (!sameState(model, first.state, model.init)) return fail(0, `row 0 holds ${model.leanState(first.state)}, not the start state ${model.leanState(model.init)}`);

  const byKey = new Map<string, number>();
  const byTerm = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] as Row<S>;
    const term = model.leanState(row.state);
    const key = model.key(row.state);
    // One state on two rows is a search that did not recognise a state it had seen: the count would be wrong.
    const twin = byKey.get(key);
    if (twin !== undefined) return fail(i, `row ${i} (${term}) is the same state as row ${twin}: a state is listed twice`);
    const alike = byTerm.get(term);
    if (alike !== undefined) return fail(i, `row ${i} (${term}) prints the same Lean term as row ${alike}, but their keys differ: key and leanState must agree on which states are equal`);
    byKey.set(key, i);
    byTerm.set(term, i);

    if (bad(row.state) !== false) return fail(i, `row ${i} (${term}) is a bad state`);
    if (row.succ.length !== model.events.length) return fail(i, `row ${i} (${term}) lists ${row.succ.length} successors for ${model.events.length} events`);
    for (let k = 0; k < model.events.length; k += 1) {
      const event = model.events[k] as E;
      const j = row.succ[k] as number;
      const target = Number.isInteger(j) ? rows[j] : undefined;
      const next = model.step(row.state, event, removed);
      if (target === undefined) return fail(i, `row ${i} (${term}): event ${model.leanEvent(event)} points at index ${j}, which is not on the list`);
      if (!sameState(model, next, target.state)) {
        return fail(i, `row ${i} (${term}): event ${model.leanEvent(event)} leads to ${model.leanState(next)}, but the list points at row ${j}, which holds ${model.leanState(target.state)}`);
      }
    }
  }
  return { ok: true };
}

/** The check of a "yes" certificate. The first failing step is named, counted from 1. */
export function checkSteps<S, E>(model: Model<S, E>, off: readonly string[], bad: (state: S) => boolean, steps: readonly Step<S>[]): SelfCheck {
  const removed = new SwitchSet(model.switches, off);
  let state = model.init;
  for (let n = 0; n < steps.length; n += 1) {
    const step = steps[n] as Step<S>;
    if (!Number.isInteger(step.event) || step.event < 0 || step.event >= model.events.length) return fail(n + 1, `step ${n + 1} names an event the model does not list`);
    const event = model.events[step.event] as E;
    const next = model.step(state, event, removed);
    if (!sameState(model, next, step.state)) {
      return fail(n + 1, `step ${n + 1}: event ${model.leanEvent(event)} leads from ${model.leanState(state)} to ${model.leanState(next)}, but the trace says ${model.leanState(step.state)}`);
    }
    state = step.state;
  }
  if (bad(state) !== true) return fail(steps.length, `the trace ends in ${model.leanState(state)}, which is not a bad state`);
  return { ok: true };
}
