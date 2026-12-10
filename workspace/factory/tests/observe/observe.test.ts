// The harness's findings, in process: what it writes for an honest step, and how it refuses an
// abstraction that hides state (between two records, or along a real history), a partial step, a
// step that is not deterministic, a γ that is not a right inverse of α, and a history depth out of
// range. Production's code here is a few lines of TypeScript in this file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_HISTORY_RUNS, observe } from "../../src/observe/observe.ts";
import { bellAdapter, HONEST, type Step } from "../connect/observed-helpers.ts";

function findings(result: ReturnType<typeof observe>): string[] {
  return result.ok ? [] : result.findings;
}

test("an honest step: the table, the traces replayed and every history up to the depth", () => {
  const result = observe(bellAdapter());
  assert.ok(result.ok, findings(result).join("\n"));
  assert.deepEqual(result.states.map((state) => state.abstract), [{ rung: false }, { rung: true }]);
  assert.deepEqual(result.rows, [
    { state: 0, call: "press", next: 1, response: "ring" },
    { state: 0, call: "noise", next: 0, response: "silent" },
    { state: 1, call: "press", next: 1, response: "silent" },
    { state: 1, call: "noise", next: 1, response: "silent" },
  ]);
  assert.deepEqual(result.traces, [{ source: "Wrong.noDedupe_breaks_goal1", calls: ["press", "press"], responses: ["ring", "silent"], states: [1, 1] }]);
  // Two calls, two press messages: 2 × (2 + 4 + … + 64) steps.
  assert.deepEqual(result.histories, { depth: 6, runs: 252 });
  // Production cannot change the harness's records: every input is a copy.
  const mutating: Step = (record, message) => {
    (record as { armed: boolean }).armed = !record.armed;
    return HONEST({ ...record, armed: !record.armed }, message);
  };
  assert.ok(observe(bellAdapter(mutating)).ok);
});

test("planted: a step that rings on every press is observed as it is; the table is not what the goals want", () => {
  const ringsTwice: Step = (record, message) => (message.type === "PRESS" ? { record: { ...record, pressCount: record.pressCount + 1 }, response: "RING" } : { record, response: "IGNORE" });
  const result = observe(bellAdapter(ringsTwice));
  assert.ok(result.ok, findings(result).join("\n"));
  assert.equal(result.states.length, 1);
  assert.deepEqual(result.traces[0]?.responses, ["ring", "ring"]);
});

test("planted: the abstraction hides state that two records of one abstract state disagree on", () => {
  const everyFourth: Step = (record, message) => {
    const next = HONEST(record, message);
    return message.type === "PRESS" && !record.armed && record.pressCount % 4 === 0 ? { ...next, response: "RING" } : next;
  };
  assert.deepEqual(findings(observe(bellAdapter(everyFourth))), [
    'the abstraction hides state that production\'s step reads: on the abstract state 1 {"rung":true} with the call press, record 0 with message 0 goes to {"rung":true} and answers silent and record 1 with message 0 goes to {"rung":true} and answers ring',
  ]);
});

test("planted: a counter that no record of γ reaches shows on a real history, and only there", () => {
  const thirdPress: Step = (record, message) => {
    const next = HONEST(record, message);
    return message.type === "PRESS" && record.pressCount === 2 ? { ...next, response: "RING" } : next;
  };
  assert.deepEqual(findings(observe(bellAdapter(thirdPress))), ["the abstraction hides state along a real history: press, press, press (message index 0): production reached 1 and answered ring, the table says 1 and silent"]);
  // At a depth of two the same production passes: the depth is part of what the person approves.
  assert.equal(observe(bellAdapter(thirdPress, { historyDepth: 2 })).ok, true);
});

test("planted: a partial step is recorded as a row that throws, when every concretization throws the same", () => {
  const noiseAfterRing: Step = (record, message) => {
    if (message.type === "NOISE" && !record.armed) throw new RangeError("no noise after a ring");
    return HONEST(record, message);
  };
  const result = observe(bellAdapter(noiseAfterRing));
  assert.ok(result.ok, findings(result).join("\n"));
  assert.deepEqual(result.rows[3], { state: 1, call: "noise", throws: "RangeError" });
});

test("planted: a step that is not deterministic, a γ that is not a right inverse of α, views that disagree", () => {
  let calls = 0;
  const flaky: Step = (record, message) => {
    calls += 1;
    return { ...HONEST(record, message), record: { ...HONEST(record, message).record, last: `t${calls}` } };
  };
  assert.match(findings(observe(bellAdapter(flaky)))[0] ?? "", /^production's step is not deterministic on the abstract state 0 with the call press \(record 0 with message 0\)$/);

  const badGamma = bellAdapter(HONEST, {
    gamma: { state: () => [{ armed: false, pressCount: 0, last: null }], call: (call) => (call === "press" ? [{ type: "PRESS", id: "d1" }] : [{ type: "NOISE", id: "n1" }]) },
  });
  assert.match(findings(observe(badGamma))[0] ?? "", /^γ is not a right inverse of α: record 0 of γ\(\{"rung":false\}\) has α \{"rung":true\}$/);

  const hiddenView = bellAdapter(HONEST, { views: { rung: { type: "bool", of: (record) => record.last === null } } });
  assert.match(findings(observe(hiddenView))[0] ?? "", /^the abstraction hides state that the view rung reads: on the abstract state 0/);
});

test("refused: a history depth out of range, and one that would run past the limit", () => {
  for (const depth of [0, 65, 2.5]) {
    assert.deepEqual(findings(observe(bellAdapter(HONEST, { historyDepth: depth }))), [
      `the adapter's historyDepth must be a whole number from 1 to 64, found ${depth}: every history up to that many calls is run on production`,
    ]);
  }
  assert.deepEqual(findings(observe(bellAdapter(HONEST, { historyDepth: 30 }))), [
    `every history of up to 30 calls is more than ${MAX_HISTORY_RUNS} production steps with 2 calls and 2 messages each: lower historyDepth in the adapter, which the person approves again`,
  ]);
  assert.match(findings(observe(bellAdapter(HONEST, { maxStates: 1 })))[0] ?? "", /^more than 1 abstract states are reachable/);
});
