// The tool's check of its own evidence: honest lists pass, and each planted fault is refused
// with the first failing row named.
import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalKey, type Model } from "../../src/evidence/model.ts";
import { decide, explore, type Row, type Step } from "../../src/evidence/search.ts";
import { checkRows, checkSteps, type SelfCheck } from "../../src/evidence/self-check.ts";
import bell, { type State } from "./fixtures/bell/tools/model.ts";
import grid from "./fixtures/grid/tools/model.ts";
import order from "./fixtures/order/tools/model.ts";
import { badOf, exploreSkipping } from "./helpers.ts";

function bellRows(): Row<State>[] {
  const finding = decide(explore(bell, []), badOf(bell, "Q1"));
  assert.equal(finding.answer, "no");
  return finding.answer === "no" ? finding.rows.map((row) => ({ state: row.state, succ: [...row.succ] })) : [];
}

function bellSteps(): Step<State>[] {
  const finding = decide(explore(bell, ["once"]), badOf(bell, "Q1"));
  assert.equal(finding.answer, "yes");
  return finding.answer === "yes" ? [...finding.steps] : [];
}

function refusedAt(check: SelfCheck, at: number, problem: RegExp): void {
  assert.equal(check.ok, false);
  if (check.ok) return;
  assert.equal(check.at, at, check.problem);
  assert.match(check.problem, problem);
  assert.equal(check.problem.includes("\n"), false);
}

const Q1 = badOf(bell, "Q1");

test("every list the search gives for the fixtures passes", () => {
  for (const off of [[], ["signature"], ["dedupe"], ["paidFirst"]]) {
    for (const bad of Object.values(order.bad)) {
      const finding = decide(explore(order, off), bad);
      if (finding.answer === "no") assert.deepEqual(checkRows(order, off, bad, finding.rows), { ok: true });
      if (finding.answer === "yes") assert.deepEqual(checkSteps(order, off, bad, finding.steps), { ok: true });
      assert.notEqual(finding.answer, "unknown");
    }
  }
  assert.deepEqual(checkRows(bell, [], Q1, bellRows()), { ok: true });
  assert.deepEqual(checkSteps(bell, ["once"], Q1, bellSteps()), { ok: true });
  const cells = decide(explore(grid, []), badOf(grid, "Q1"));
  assert.deepEqual(cells.answer === "no" && checkRows(grid, [], badOf(grid, "Q1"), cells.rows), { ok: true });
});

test("planted: an empty list has no start state", () => {
  refusedAt(checkRows(bell, [], Q1, []), 0, /the start state is not on it/);
});

test("planted: a list whose row 0 is not the start state", () => {
  const rows = bellRows();
  const swapped = [rows[1], rows[0], ...rows.slice(2)] as Row<State>[];
  refusedAt(checkRows(bell, [], Q1, swapped), 0, /^row 0 holds \{ pressed := true, rings := 0, light := false \}, not the start state/);
});

test("planted: a wrong successor index", () => {
  const rows = bellRows();
  rows[3] = { state: (rows[3] as Row<State>).state, succ: [3, 3, 4] };
  refusedAt(checkRows(bell, [], Q1, rows), 3, /^row 3 .*event Model\.Event\.toggle leads to \{ pressed := true, rings := 1, light := true \}, but the list points at row 4/);
});

test("planted: a row with a successor missing, and one with a successor too many", () => {
  const short = bellRows();
  short[2] = { state: (short[2] as Row<State>).state, succ: [4, 2] };
  refusedAt(checkRows(bell, [], Q1, short), 2, /lists 2 successors for 3 events/);
  const long = bellRows();
  long[2] = { state: (long[2] as Row<State>).state, succ: [4, 2, 0, 0] };
  refusedAt(checkRows(bell, [], Q1, long), 2, /lists 4 successors for 3 events/);
});

test("planted: a successor index that is not on the list", () => {
  for (const index of [6, -1, 1.5, Number.NaN]) {
    const rows = bellRows();
    rows[1] = { state: (rows[1] as Row<State>).state, succ: [1, index, 4] };
    refusedAt(checkRows(bell, [], Q1, rows), 1, /which is not on the list/);
  }
});

test("planted: a reachable state dropped from the list", () => {
  const rows = bellRows();
  const last = rows.length - 1;
  const dropped = rows.slice(0, last).map((row) => ({ state: row.state, succ: row.succ.map((j) => (j === last ? 0 : j)) }));
  refusedAt(checkRows(bell, [], Q1, dropped), 3, /^row 3 .*but the list points at row 0/);
});

test("planted: a bad state on the list", () => {
  const found = explore(bell, ["once"]);
  const rows = found.states.map((state, i) => ({ state, succ: found.succ[i] ?? [] }));
  const check = checkRows(bell, ["once"], Q1, rows);
  refusedAt(check, rows.findIndex((row) => row.state.rings >= 2), /is a bad state$/);
});

test("planted: one state on two rows", () => {
  const rows = bellRows();
  rows.push(rows[2] as Row<State>);
  refusedAt(checkRows(bell, [], Q1, rows), 6, /^row 6 .* is the same state as row 2: a state is listed twice$/);
});

test("planted: a list made for another machine", () => {
  // The search forgot to switch the rule off: its list is closed for the full machine only.
  refusedAt(checkRows(bell, ["once"], Q1, bellRows()), 3, /^row 3 .*event Model\.Event\.ring leads to \{ pressed := true, rings := 2, light := false \}/);
});

test("planted: a search that skips one step still gives a list, and the check names the row", () => {
  const found = exploreSkipping(order, ["signature"], (state, event) => state === 0 && event === 1);
  const finding = decide(found, badOf(order, "Q2"));
  assert.equal(finding.answer, "no", "the planted bug hides the bad state");
  refusedAt(checkRows(order, ["signature"], badOf(order, "Q2"), finding.answer === "no" ? finding.rows : []), 0, /^row 0 .*event Model\.Event\.forged leads to/);
});

test("planted: a key and a Lean term that disagree about which states are equal", () => {
  // The Lean term leaves the light out, so two listed states print alike.
  const blind: Model<State, "press" | "ring" | "toggle"> = { ...bell, leanState: (s) => `{ pressed := ${s.pressed}, rings := ${s.rings} }` };
  refusedAt(checkRows(blind, [], Q1, bellRows()), 2, /^row 2 .* prints the same Lean term as row 0, but their keys differ/);
  // The key leaves the light out: the search merges states that Lean tells apart.
  const merged: Model<State, "press" | "ring" | "toggle"> = { ...bell, key: (s) => canonicalKey({ pressed: s.pressed, rings: s.rings }) };
  const finding = decide(explore(merged, []), Q1);
  refusedAt(checkRows(merged, [], Q1, finding.answer === "no" ? finding.rows : []), 0, /^row 0 .*event Model\.Event\.toggle leads to \{ pressed := false, rings := 0, light := true \}/);
});

test("planted: a trace with a wrong step", () => {
  const steps = bellSteps();
  steps[1] = { event: 1, state: { pressed: true, rings: 2, light: false } };
  refusedAt(checkSteps(bell, ["once"], Q1, steps), 2, /^step 2: event Model\.Event\.ring leads from .* to \{ pressed := true, rings := 1, light := false \}, but the trace says/);
});

test("planted: a trace that does not end in a bad state", () => {
  refusedAt(checkSteps(bell, ["once"], Q1, bellSteps().slice(0, 2)), 2, /which is not a bad state$/);
  refusedAt(checkSteps(bell, [], Q1, []), 0, /which is not a bad state$/);
});

test("planted: a trace for another machine, and one with an event the model does not list", () => {
  refusedAt(checkSteps(bell, [], Q1, bellSteps()), 3, /^step 3: /);
  const steps = bellSteps();
  steps[0] = { event: 7, state: (steps[0] as Step<State>).state };
  refusedAt(checkSteps(bell, ["once"], Q1, steps), 1, /names an event the model does not list/);
});
