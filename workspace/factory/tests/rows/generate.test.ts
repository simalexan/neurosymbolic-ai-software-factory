// Which rows are asked, read off the bell's table: per goal a row it forbids and an allowed near
// miss of it, every behaviour of one call, never a row that Lean cannot decide, and an order of the
// numbers that says nothing about why a row was picked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blindOrder, generate } from "../../src/rows/generate.ts";
import { forbiddenBy, searchWitness, witnessAnswers, witnessGives, witnessTable } from "../../src/rows/table.ts";
import { lastPart, rowWords } from "../../src/rows/vocab.ts";
import { bellTable, NOISE, PRESS, RING, SILENT } from "./helpers.ts";

const TABLE = bellTable(4);

function words(row: { worldIndex: number; calls: readonly string[]; answers: readonly string[] }): string {
  return rowWords(TABLE.worlds[row.worldIndex]?.flags ?? [], row.calls, row.answers);
}

test("the table: a row is forbidden by its own history, by a shorter part of it, or not at all", () => {
  assert.deepEqual(forbiddenBy(TABLE, [PRESS], [SILENT]).map((hit) => [hit.goal, hit.prefix]), [[1, 1]]);
  assert.deepEqual(forbiddenBy(TABLE, [NOISE], [RING]).map((hit) => [hit.goal, hit.prefix]), [[2, 1]]);
  // The first press must ring: whatever follows, an implementation that answers silent to it breaks goal 1 on that history.
  assert.deepEqual(forbiddenBy(TABLE, [PRESS, PRESS], [SILENT, RING]).map((hit) => [hit.goal, hit.prefix]), [[1, 1]]);
  // Noise first, then a press: the noise alone is a history of a world in which the button was never pressed.
  const noiseFirst = forbiddenBy(TABLE, [NOISE, PRESS], [RING, SILENT]);
  assert.deepEqual(noiseFirst.map((hit) => [hit.goal, hit.prefix]), [[2, 1]]);
  assert.deepEqual(TABLE.worlds[noiseFirst[0]?.world ?? -1]?.flags, [["pressed", false]]);
  assert.deepEqual(forbiddenBy(TABLE, [PRESS], [RING]), []);
});

test("the witness search finds an implementation that gives an allowed row and meets both checks up to the bound, and none for a forbidden one", () => {
  const root = searchWitness(TABLE, [PRESS, NOISE], [RING, SILENT]);
  assert.notEqual(root, null);
  if (root === null) return;
  assert.equal(witnessGives(root, [PRESS, NOISE], [RING, SILENT]), true);
  assert.deepEqual(witnessAnswers(root, [PRESS, PRESS, PRESS]), [RING, SILENT, SILENT]);
  assert.equal(searchWitness(TABLE, [PRESS, PRESS], [RING, RING]), null);
  const table = witnessTable(root, 1, TABLE.responses);
  // The start is state 0; histories past the bound go to the sink, which answers the first answer.
  assert.equal(table.table.some(([state]) => state === 0), true);
  assert.deepEqual(table.sink[1], RING);
  assert.equal(table.table.every(([, c, , r]) => [PRESS, NOISE].includes(c) && [RING, SILENT].includes(r)), true);
});

test("per goal: a row it forbids on its own history and an allowed row one answer away; once: every behaviour of one call", () => {
  const generation = generate(TABLE, 6, 3, []);
  const picked = generation.rows.map(words);
  assert.deepEqual(generation.goalsWithNone, []);
  // Every behaviour of one call, the do-nothing one among them.
  for (const one of ["pressed; press -> ring", "pressed; press -> silent", "not pressed; noise -> ring", "not pressed; noise -> silent"]) assert.ok(picked.includes(one), one);
  for (const goal of [1, 2]) {
    const forbidden = generation.rows.filter((row) => forbiddenBy(TABLE, row.calls, row.answers).some((hit) => hit.goal === goal && hit.prefix === row.calls.length));
    assert.ok(forbidden.length > 0, `goal ${goal} has a row it forbids`);
    const allowed = generation.rows.filter((row) => forbiddenBy(TABLE, row.calls, row.answers).length === 0);
    const nearMiss = forbidden.some((f) => allowed.some((a) => a.calls.join() === f.calls.join() && a.answers.filter((r, i) => r !== f.answers[i]).length === 1));
    assert.ok(nearMiss, `goal ${goal} has an allowed near miss`);
  }
  // Never a row that no part forbids and that no implementation meeting both checks gives.
  for (const row of generation.rows) {
    const decided = forbiddenBy(TABLE, row.calls, row.answers).length > 0 || searchWitness(TABLE, row.calls, row.answers) !== null;
    assert.ok(decided, words(row));
  }
  // At most six per goal, the one-call rows apart, and no row twice.
  assert.equal(new Set(picked).size, picked.length);
  for (const goal of [1, 2]) assert.ok(generation.rows.filter((row) => row.forGoal === goal).length <= 6);
});

test("rows already in the record are not picked again", () => {
  const first = generate(TABLE, 6, 3, []);
  const again = generate(TABLE, 6, 3, first.rows);
  assert.deepEqual(again.rows, []);
});

test("a goal that forbids nothing short is said so, and gets no row of its own", () => {
  const onlyTwo = bellTable(4, [2]);
  const generation = generate({ ...onlyTwo, goals: [2, 3] }, 6, 3, []);
  assert.deepEqual(generation.goalsWithNone, [3]);
  assert.equal(generation.rows.some((row) => row.forGoal === 3), false);
});

test("blind: the numbers follow the rows' words only, so the order they were picked in cannot be read from them", () => {
  const generation = generate(TABLE, 6, 3, []);
  const ordered = blindOrder("bell", generation.rows, words);
  const reversed = blindOrder("bell", [...generation.rows].reverse(), words);
  assert.deepEqual(ordered.map(words), reversed.map(words));
  assert.notDeepEqual(ordered.map(words), generation.rows.map(words));
  // Another component gets another order of the same rows.
  assert.notDeepEqual(blindOrder("ledger", generation.rows, words).map(words), ordered.map(words));
  assert.equal(lastPart(PRESS), "press");
});
