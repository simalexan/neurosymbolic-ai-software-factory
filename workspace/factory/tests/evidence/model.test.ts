// defineModel: what a tools/model.ts must hold, and that it names the switches and questions of model.json.
import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalKey, defineModel, ModelError, modelProblems, type Model } from "../../src/evidence/model.ts";
import bell from "./fixtures/bell/tools/model.ts";
import { fixtureModelFile } from "./helpers.ts";

type Light = { readonly on: boolean };

function light(): Model<Light, "flip"> {
  return {
    switches: ["stuck"],
    events: ["flip"],
    init: { on: false },
    step: (s, _e, off) => (off.has("stuck") ? s : { on: !s.on }),
    bad: { Q1: (s) => s.on },
    key: canonicalKey,
    leanState: (s) => `(Model.State.mk ${s.on})`,
    leanEvent: (e) => `Model.Event.${e}`,
  };
}

const IDS = { switches: [{ id: "stuck" }], questions: [{ id: "Q1" }] };

function problemsOfThrow(body: () => unknown): readonly string[] {
  try {
    body();
  } catch (error) {
    assert.ok(error instanceof ModelError);
    return error.problems;
  }
  return assert.fail("nothing was thrown");
}

test("a complete definition is accepted, alone and against its model.json", () => {
  assert.deepEqual(modelProblems(light()), []);
  assert.deepEqual(modelProblems(light(), IDS), []);
  assert.deepEqual(modelProblems(bell, fixtureModelFile("bell")), []);
});

test("defineModel returns the definition frozen, and a second call on its result changes nothing", () => {
  const model = defineModel(light(), IDS);
  assert.equal(Object.isFrozen(model), true);
  assert.equal(Object.isFrozen(model.switches), true);
  assert.equal(Object.isFrozen(model.events), true);
  assert.equal(Object.isFrozen(model.bad), true);
  assert.deepEqual(defineModel(model, IDS), model);
});

test("a definition that is not an object is refused in one line", () => {
  for (const value of [undefined, null, 7, "model", [light()], () => light()]) {
    assert.deepEqual(modelProblems(value), ["tools/model.ts: the default export must be a model definition (use defineModel)"]);
  }
});

test("every missing key and every unknown key is named", () => {
  const { leanEvent: _dropped, ...rest } = light();
  assert.deepEqual(modelProblems({ ...rest, leanstate: rest.leanState, colour: "red" }), [
    "tools/model.ts: colour is an unknown key",
    "tools/model.ts: leanstate is an unknown key",
    "tools/model.ts: leanEvent is missing",
  ]);
});

test("a field of the wrong kind is named", () => {
  assert.deepEqual(modelProblems({ ...light(), switches: "stuck" }), ["tools/model.ts: switches must be a list of switch ids"]);
  assert.deepEqual(modelProblems({ ...light(), switches: ["stuck", "stuck"] }), ['tools/model.ts: switches lists an id more than once: "stuck"']);
  assert.deepEqual(modelProblems({ ...light(), events: "flip" }), ["tools/model.ts: events must be a list"]);
  assert.deepEqual(modelProblems({ ...light(), events: [] }), ["tools/model.ts: events must list at least one event"]);
  assert.deepEqual(modelProblems({ ...light(), init: undefined }), ["tools/model.ts: init must be the start state"]);
  assert.deepEqual(modelProblems({ ...light(), step: "flip", key: 1 }), ["tools/model.ts: step must be a function", "tools/model.ts: key must be a function"]);
  assert.deepEqual(modelProblems({ ...light(), bad: {} }), ["tools/model.ts: bad must hold at least one predicate"]);
  assert.deepEqual(modelProblems({ ...light(), bad: { Q1: true } }), ["tools/model.ts: bad must map each question id to a function from a state to true or false"]);
});

test("planted: a definition without a predicate for a question of model.json is refused", () => {
  const ids = { switches: [{ id: "stuck" }], questions: [{ id: "Q1" }, { id: "Q2" }] };
  assert.deepEqual(modelProblems(light(), ids), ['tools/model.ts: question ids of model.json missing here: "Q2"']);
  assert.deepEqual(problemsOfThrow(() => defineModel(light(), ids)), ['tools/model.ts: question ids of model.json missing here: "Q2"']);
});

test("switch ids and question ids must be the same on both sides, in both directions", () => {
  const ids = { switches: [{ id: "jammed" }, { id: "dim" }], questions: [{ id: "Q9" }] };
  assert.deepEqual(modelProblems(light(), ids), [
    'tools/model.ts: switch ids of model.json missing here: "dim", "jammed"',
    'tools/model.ts: switch ids that model.json does not list: "stuck"',
    'tools/model.ts: question ids of model.json missing here: "Q9"',
    'tools/model.ts: question ids that model.json does not list: "Q1"',
  ]);
  // The order of the ids does not matter: the tools take the order from model.json.
  const reordered = { ...light(), switches: ["b", "a"], bad: { Q2: () => false, Q1: () => false } };
  assert.deepEqual(modelProblems(reordered, { switches: [{ id: "a" }, { id: "b" }], questions: [{ id: "Q1" }, { id: "Q2" }] }), []);
});

test("defineModel throws every problem at once, one line each", () => {
  const problems = problemsOfThrow(() => defineModel({ ...light(), events: [], key: undefined as unknown as (s: Light) => string }));
  assert.deepEqual(problems, ["tools/model.ts: events must list at least one event", "tools/model.ts: key must be a function"]);
  for (const problem of problems) assert.equal(problem.includes("\n"), false);
});

test("canonicalKey does not depend on the order fields were written in", () => {
  assert.equal(canonicalKey({ a: 1, b: [true, null, "x"] }), canonicalKey({ b: [true, null, "x"], a: 1 }));
  assert.notEqual(canonicalKey({ a: 1, b: 2 }), canonicalKey({ a: 2, b: 1 }));
  assert.equal(canonicalKey(3), "3");
});

test("canonicalKey refuses a state that would not print faithfully", () => {
  // Without the refusal two different sets would share the key {}.
  assert.throws(() => canonicalKey({ seen: new Set(["a"]) }), TypeError);
  assert.throws(() => canonicalKey({ seen: new Map([["a", 1]]) }), TypeError);
  assert.throws(() => canonicalKey({ n: Number.NaN }), TypeError);
  assert.throws(() => canonicalKey({ n: undefined }), TypeError);
  assert.throws(() => canonicalKey([() => 1]), TypeError);
});
