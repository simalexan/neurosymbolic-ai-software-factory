// connect/observed.json: the strict reader accepts exactly the one byte form the harness writes,
// and refuses every other file with a line that says what is wrong.
import assert from "node:assert/strict";
import { test } from "node:test";
import { atCommit, MAX_STATES, parseObserved, renderObserved, throwingRows, type ObservedFile } from "../../src/connect/observed-format.ts";
import { ALPHA, bellObserved, bellObservedText, COMMIT } from "./observed-helpers.ts";

function problemsOf(change: (file: any) => void): string[] {
  const file = structuredClone(bellObserved()) as any;
  change(file);
  const parsed = parseObserved(renderObserved(file as ObservedFile));
  assert.equal(parsed.ok, false, "the reader accepted a changed file");
  return parsed.ok ? [] : parsed.problems;
}

function refused(change: (file: any) => void, expected: RegExp): void {
  const problems = problemsOf(change);
  assert.ok(problems.some((problem) => expected.test(problem)), `no problem matches ${String(expected)}:\n${problems.join("\n")}`);
}

test("the harness's own bytes are read back, with a commit and with none recorded, and the value is frozen", () => {
  for (const commit of [COMMIT, null]) {
    const text = bellObservedText(commit);
    assert.equal(renderObserved(bellObserved(commit)), text);
    const parsed = parseObserved(text);
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
    assert.deepEqual(parsed.value, bellObserved(commit));
    assert.equal(Object.isFrozen(parsed.value.rows[0]), true);
  }
  assert.equal(atCommit(COMMIT), `at commit ${COMMIT}`);
  assert.equal(atCommit(null), "with no commit recorded (no repository around the adapter, or no commit yet)");
});

test("one byte form: the same content in any other layout is refused", () => {
  const value = JSON.parse(bellObservedText()) as unknown;
  const text = bellObservedText();
  for (const other of [`${JSON.stringify(value, null, 2)}\n`, `${JSON.stringify(value)}\n`, text.slice(0, -1), `${text}\n`, text.replaceAll("\n", "\r\n"), text.replace('"observed": 1,', '"observed":1,'), ` ${text}`]) {
    const parsed = parseObserved(other);
    assert.equal(parsed.ok, false, other);
    if (!parsed.ok && parsed.problems.length === 1) assert.match(parsed.problems[0] ?? "", /is not byte for byte what the harness writes|connect\/observed\.json/);
  }
  const reformatted = parseObserved(`${JSON.stringify(value, null, 2)}\n`);
  assert.deepEqual(reformatted.ok ? [] : reformatted.problems, ["connect/observed.json is not byte for byte what the harness writes for its content (it was edited, or written by another program)"]);
  // A key written twice is refused before anything else.
  const twice = parseObserved(text.replace('"observed": 1,', '"observed": 1,\n"observed": 1,'));
  assert.equal(twice.ok, false);
  assert.match(twice.ok ? "" : (twice.problems[0] ?? ""), /duplicate key "observed"/);
});

test("refused: the top level and the production block", () => {
  const raw = (text: string): string[] => {
    const parsed = parseObserved(text);
    return parsed.ok ? ["accepted"] : parsed.problems;
  };
  assert.ok(raw(bellObservedText().replace('"observed": 1,', '"observed": 1,\n"extra": 1,')).some((problem) => /extra is an unknown key/.test(problem)));
  assert.ok(raw(bellObservedText().replace(',\n"histories": {"depth":6,"runs":252}', "")).some((problem) => /histories is missing/.test(problem)));
  assert.ok(raw(bellObservedText().replace('"observed": 1,', '"observed": 2,')).some((problem) => /observed must be 1/.test(problem)));
  refused((file) => (file.component = "Bell"), /component must be a component name/);
  refused((file) => (file.production.commit = COMMIT.toUpperCase()), /production\.commit must be a commit id of 40 lowercase hex digits, or null when no commit was recorded/);
  refused((file) => (file.production.commit = COMMIT.slice(1)), /production\.commit must be/);
  refused((file) => (file.production.commit = 7), /production\.commit must be/);
  refused((file) => delete file.production.commit, /commit is missing/);
  refused((file) => (file.production.harness = "abc"), /production\.harness must be a SHA-256/);
  refused((file) => (file.production.alpha = ALPHA.toUpperCase()), /production\.alpha must be a SHA-256/);
  refused((file) => (file.production.when = "today"), /when is an unknown key/);
});

test("refused: calls and views", () => {
  refused((file) => (file.calls = []), /calls must list at least one call/);
  refused((file) => (file.calls[0].name = "Press"), /calls\[0\]\.name must start with a small letter/);
  refused((file) => (file.calls[0].name = "match"), /calls\[0\]\.name may not be "match"/);
  refused((file) => (file.calls[1].name = "press"), /a call is used more than once/);
  refused((file) => (file.calls[0].concretizations = 0), /calls\[0\]\.concretizations must be a whole number from 1 up/);
  refused((file) => (file.calls = Array.from({ length: 65 }, (_, index) => ({ name: `c${index}`, concretizations: 1 }))), /calls holds 65 entries, and the limit is 64/);
  refused((file) => (file.views[0].type = "int"), /views\[0\]\.type must be "bool", "nat" or "ctor"/);
  refused((file) => (file.views[0].name = "init"), /a view may not be called "init"/);
  refused((file) => (file.views = [file.views[0], file.views[0]]), /a view is used more than once/);
});

test("refused: states", () => {
  refused((file) => (file.states[1].id = 2), /states\[1\]\.id must be 1/);
  refused((file) => (file.states[1].abstract = { rung: false }), /states\[1\]\.abstract repeats states\[0\]\.abstract/);
  refused((file) => (file.states[0].abstract = { Rung: false }), /has a field "Rung"/);
  refused((file) => (file.states[0].abstract = { rung: { deep: true } }), /abstract\.rung must be true, false, a whole number or a short word/);
  refused((file) => (file.states[0].abstract = { note: "has space" }), /abstract\.note must be true, false/);
  refused((file) => (file.states[0].views = {}), /states\[0\]\.views\.rung is missing/);
  refused((file) => (file.states[0].views.extra = 1), /extra is an unknown key/);
  refused((file) => (file.states[0].views.rung = 1), /views\.rung must be true or false \(a bool view\)/);
  refused((file) => (file.states[0].concretizations = 0), /states\[0\]\.concretizations must be a whole number from 1 up/);
  refused((file) => (file.states = []), /states must list at least one state/);
  refused(
    (file) => (file.states = Array.from({ length: MAX_STATES + 1 }, (_, id) => ({ id, abstract: { n: id }, views: { rung: false }, concretizations: 1 }))),
    new RegExp(`states holds ${MAX_STATES + 1} entries, and the limit is ${MAX_STATES}`),
  );
});

test("refused: rows", () => {
  refused((file) => file.rows.pop(), /rows must hold exactly one row per state and call \(2 times 2 is 4\), found 3/);
  refused((file) => ([file.rows[0], file.rows[1]] = [file.rows[1], file.rows[0]]), /rows\[0\]\.call must be "press"/);
  refused((file) => (file.rows[2].state = 0), /rows\[2\]\.state must be 1/);
  refused((file) => (file.rows[0].next = 5), /rows\[0\]\.next must be the id of a state \(0 to 1\), found 5/);
  refused((file) => (file.rows[0].response = "Ring"), /rows\[0\]\.response must start with a small letter/);
  refused((file) => (file.rows[0] = { state: 0, call: "press", throws: "1bad" }), /rows\[0\]\.throws must be the name of an error/);
  refused((file) => (file.rows[0] = { state: 0, call: "press", throws: "TypeError", next: 1 }), /next is an unknown key/);
});

test("refused: traces and histories", () => {
  refused((file) => (file.traces[0].calls = ["press", "ping"]), /traces\[0\]\.calls\[1\] must be one of the calls/);
  refused((file) => (file.traces[0].responses = ["ring"]), /traces\[0\] must hold as many responses and states as calls/);
  refused((file) => (file.traces[0].source = "two\nlines"), /traces\[0\]\.source must be one line/);
  refused((file) => (file.traces[0].states = [1, 9]), /traces\[0\]\.states\[1\] must be the id of a state/);
  refused((file) => (file.traces[0].calls = []), /traces\[0\]\.calls must hold 1 to 1024 calls/);
  refused((file) => (file.histories.depth = 0), /histories must hold depth \(1 to 64\) and runs \(a whole number from 1 up\)/);
  refused((file) => (file.histories.depth = 65), /histories must hold depth \(1 to 64\)/);
  refused((file) => (file.histories.runs = 0), /histories must hold depth/);
  refused((file) => (file.histories.width = 2), /width is an unknown key/);
});

test("a row where production threw is a valid file, and throwingRows names it", () => {
  const file = structuredClone(bellObserved()) as any;
  file.rows[3] = { state: 1, call: "noise", throws: "RangeError" };
  const parsed = parseObserved(renderObserved(file as ObservedFile));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
  assert.deepEqual(throwingRows(parsed.value), [{ state: 1, call: "noise", throws: "RangeError" }]);
  assert.deepEqual(throwingRows(bellObserved()), []);
});
