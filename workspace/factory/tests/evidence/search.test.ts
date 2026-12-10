// The search: breadth first, events in listed order, states numbered in order of discovery.
import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalKey, type Model } from "../../src/evidence/model.ts";
import { decide, DEFAULT_MAX_STATES, explore, type Finding } from "../../src/evidence/search.ts";
import { SwitchSet } from "../../src/evidence/switch-set.ts";
import bell from "./fixtures/bell/tools/model.ts";
import grid, { SIDE } from "./fixtures/grid/tools/model.ts";
import order from "./fixtures/order/tools/model.ts";
import till from "./fixtures/till/tools/model.ts";
import { badOf } from "./helpers.ts";

/** A counter that can always go one higher: more states than any limit. */
const counter: Model<number, "up" | "stay"> = {
  switches: [],
  events: ["stay", "up"],
  init: 0,
  step: (n, e) => (e === "up" ? n + 1 : n),
  bad: { five: (n) => n === 5, never: () => false },
  key: String,
  leanState: String,
  leanEvent: (e) => `Model.Event.${e}`,
};

/**
 * The same questions answered the slow way, with no queue and no parent links: all states
 * reachable in exactly 0, 1, 2, ... events, until a round adds nothing new.
 */
function byRounds<S, E>(model: Model<S, E>, off: readonly string[], bad: (state: S) => boolean): { reachable: Set<string>; nearestBad: number | null } {
  const removed = new Set(off);
  const reachable = new Set<string>([model.key(model.init)]);
  let frontier: S[] = [model.init];
  let nearestBad: number | null = bad(model.init) ? 0 : null;
  for (let round = 1; frontier.length > 0; round += 1) {
    const next: S[] = [];
    for (const state of frontier) {
      for (const event of model.events) {
        const target = model.step(state, event, removed);
        if (reachable.has(model.key(target))) continue;
        reachable.add(model.key(target));
        next.push(target);
        if (nearestBad === null && bad(target)) nearestBad = round;
      }
    }
    frontier = next;
  }
  return { reachable, nearestBad };
}

function traceLength<S>(finding: Finding<S>): number | null {
  return finding.answer === "yes" ? finding.steps.length : null;
}

test("the bell machine is listed in the order the library's README gives", () => {
  const found = explore(bell, []);
  assert.equal(found.complete, true);
  assert.deepEqual(found.states, [
    { pressed: false, rings: 0, light: false },
    { pressed: true, rings: 0, light: false },
    { pressed: false, rings: 0, light: true },
    { pressed: true, rings: 1, light: false },
    { pressed: true, rings: 0, light: true },
    { pressed: true, rings: 1, light: true },
  ]);
  assert.deepEqual(found.succ, [
    [1, 0, 2],
    [1, 3, 4],
    [4, 2, 0],
    [3, 3, 5],
    [4, 5, 1],
    [5, 5, 3],
  ]);
  assert.deepEqual(found.parent, [null, { from: 0, event: 0 }, { from: 0, event: 2 }, { from: 1, event: 1 }, { from: 1, event: 2 }, { from: 3, event: 2 }]);
});

test("a question with no bad state on a complete list is answered no, with every row", () => {
  const found = explore(bell, []);
  const finding = decide(found, badOf(bell, "Q1"));
  assert.equal(finding.answer, "no");
  assert.deepEqual(finding.answer === "no" && finding.rows.map((row) => row.succ), found.succ);
  assert.deepEqual(finding.answer === "no" && finding.rows.map((row) => row.state), found.states);
});

test("a question with a bad state is answered yes, with the steps to the nearest one", () => {
  const finding = decide(explore(bell, ["once"]), badOf(bell, "Q1"));
  assert.deepEqual(finding, {
    answer: "yes",
    steps: [
      { event: 0, state: { pressed: true, rings: 0, light: false } },
      { event: 1, state: { pressed: true, rings: 1, light: false } },
      { event: 1, state: { pressed: true, rings: 2, light: false } },
    ],
  });
});

test("a start state that is already bad needs no step", () => {
  assert.deepEqual(decide(explore(counter, []), (n) => n === 0), { answer: "yes", steps: [] });
});

test("every answer for the order model agrees with a search by rounds: same states, same distance", () => {
  const machines: (readonly string[])[] = [[], ["signature"], ["dedupe"], ["paidFirst"]];
  const answers: string[] = [];
  for (const off of machines) {
    const found = explore(order, off);
    for (const [question, bad] of Object.entries(order.bad)) {
      const slow = byRounds(order, off, bad);
      const finding = decide(found, bad);
      assert.deepEqual(new Set(found.states.map((state) => order.key(state))), slow.reachable);
      assert.equal(found.states.length, slow.reachable.size, "a state is listed twice");
      assert.equal(traceLength(finding), slow.nearestBad, `${question} without ${off.join()}`);
      answers.push(`${question} ${off[0] ?? "all"} ${finding.answer}`);
    }
  }
  // One switch changes Q1, another changes Q2, and paidFirst changes nothing.
  assert.deepEqual(answers, [
    "Q1 all no", "Q2 all no", "Q3 all yes",
    "Q1 signature no", "Q2 signature yes", "Q3 signature yes",
    "Q1 dedupe yes", "Q2 dedupe no", "Q3 dedupe yes",
    "Q1 paidFirst no", "Q2 paidFirst no", "Q3 paidFirst yes",
  ]);
});

test("every answer for the till model, whose events carry a value, agrees with a search by rounds", () => {
  const answers: string[] = [];
  for (const off of [[], ["cap"]]) {
    const found = explore(till, off);
    for (const [question, bad] of Object.entries(till.bad)) {
      const slow = byRounds(till, off, bad);
      const finding = decide(found, bad);
      assert.deepEqual(new Set(found.states.map((state) => till.key(state))), slow.reachable);
      assert.equal(traceLength(finding), slow.nearestBad, `${question} without ${off.join()}`);
      answers.push(`${question} ${off[0] ?? "all"} ${finding.answer} ${found.states.length}`);
    }
  }
  // With the cap: the empty till, totals 1 to 5 after a coin of one, totals 2 to 5 after a coin of two.
  // Without it the totals run to 7: 1 + 7 + 6 states.
  assert.deepEqual(answers, ["Q1 all no 10", "Q2 all yes 10", "Q1 cap yes 14", "Q2 cap yes 14"]);
});

test("the grid has every cell once, and each row points at its two neighbours", () => {
  const found = explore(grid, []);
  assert.equal(found.states.length, SIDE * SIDE);
  assert.equal(found.complete, true);
  found.states.forEach((state, i) => {
    const [right, up] = found.succ[i] ?? [];
    assert.deepEqual(found.states[right ?? -1], { x: (state.x + 1) % SIDE, y: state.y });
    assert.deepEqual(found.states[up ?? -1], { x: state.x, y: (state.y + 1) % SIDE });
  });
});

test("the same model gives the same list twice", () => {
  assert.deepEqual(explore(order, ["dedupe"]), explore(order, ["dedupe"]));
  assert.deepEqual(explore(grid, []), explore(grid, []));
});

test("the search stops at the limit and says so", () => {
  const found = explore(counter, [], 10);
  assert.equal(found.complete, false);
  assert.deepEqual(found.states, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // Rows exist only for the states that were expanded in full.
  assert.equal(found.succ.length, 9);
});

test("beyond the limit there is no answer, unless a listed state is already bad", () => {
  const found = explore(counter, [], 10);
  assert.deepEqual(decide(found, badOf(counter, "never")), { answer: "unknown", listed: 10 });
  assert.deepEqual(traceLength(decide(found, badOf(counter, "five"))), 5);
  // With the bad state past the limit the tool does not guess.
  assert.deepEqual(decide(explore(counter, [], 5), badOf(counter, "five")), { answer: "unknown", listed: 5 });
});

test("a limit that is exactly the number of states is enough, one less is not", () => {
  assert.equal(explore(bell, [], 6).complete, true);
  assert.equal(explore(bell, [], 5).complete, false);
  assert.equal(explore(grid, [], DEFAULT_MAX_STATES).complete, true);
});

test("planted: a limit that is not a whole number from 1 up is refused", () => {
  for (const limit of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.throws(() => explore(bell, [], limit), RangeError);
});

test("planted: a step that changes its argument is stopped at the change", () => {
  type Box = { n: number };
  const mutating: Model<Box, "inc"> = {
    switches: [],
    events: ["inc"],
    init: { n: 0 },
    step: (s) => {
      s.n = (s.n + 1) % 3;
      return s;
    },
    bad: { Q1: () => false },
    key: canonicalKey,
    leanState: (s) => String(s.n),
    leanEvent: () => "Model.Event.inc",
  };
  assert.throws(() => explore(mutating, []), /read only|read-only/i);
});

test("planted: a step that asks about a switch the model does not list is an error, not a silent no", () => {
  const typo: Model<number, "go"> = { ...counter, switches: ["dedupe"], events: ["go"], step: (n, _e, off) => (off.has("dedup") ? n + 1 : n), leanEvent: () => "Model.Event.go" };
  assert.throws(() => explore(typo, []), /asked about the switch "dedup"/);
  assert.throws(() => explore(counter, ["missing"]), /no switch "missing"/);
});

test("planted: a key that is not a string, a step that returns nothing and a predicate that returns no boolean are errors", () => {
  assert.throws(() => explore({ ...counter, key: ((n: number) => n) as unknown as (n: number) => string }, [], 5), /key must return a string/);
  assert.throws(() => explore({ ...counter, step: (() => undefined) as unknown as (n: number) => number }, [], 5), /step returned nothing/);
  assert.throws(() => decide(explore(counter, [], 5), (() => "yes") as unknown as (n: number) => boolean), /must return true or false/);
});

test("the set of removed switches answers for listed ids only", () => {
  const off = new SwitchSet(["a", "b"], ["a"]);
  assert.equal(off.has("a"), true);
  assert.equal(off.has("b"), false);
  assert.throws(() => off.has("c"));
  assert.throws(() => new SwitchSet(["a"], ["z"]));
});
