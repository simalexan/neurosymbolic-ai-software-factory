// rows.json: one byte form, every refusal of the strict reader, and the blindness rule it holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECKSUM_KEY, checksumOf, renderSealed } from "../../src/readback/sealed-json.ts";
import { draftWords, effectiveSays, parseRows, readRows, renderRows, rowedGoals, rowsShape, withoutVerdicts, writeRows, type FrozenRows, type Row, type RowsRecord } from "../../src/rows/record.ts";
import { asRecord, BELL_ROWS, unanswered } from "./samples.ts";
import { bellWithRows, withRowsWorkspace } from "./helpers.ts";

const RECORD = asRecord(BELL_ROWS);

/** The record's text with `change` applied to its parsed JSON and the checksum computed again: what a careful hand would write. */
function resealed(record: RowsRecord, change: (value: Record<string, unknown>) => void): string {
  const value = JSON.parse(renderRows(record)) as Record<string, unknown>;
  delete value[CHECKSUM_KEY];
  change(value);
  return renderSealed(value);
}

function problems(text: string): string[] {
  const parsed = parseRows(text, "bell");
  return parsed.ok ? [] : parsed.problems;
}

function rowAt(value: Record<string, unknown>, index: number): Record<string, unknown> {
  return (value["rows"] as Record<string, unknown>[])[index] as Record<string, unknown>;
}

test("one byte form: the rendered text reads back to the same record, and any other spelling of it is refused", () => {
  const text = renderRows(RECORD);
  const parsed = parseRows(text, "bell");
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(renderRows(parsed.value), text);
  assert.equal(text.endsWith("\n"), true);
  // Keys sorted at every level, two spaces of indentation, a checksum of the rest.
  assert.match(text, /^\{\n {2}"bound": 4,\n {2}"callType": "Spec\.Call",\n {2}"checksum": "[0-9a-f]{64}",\n {2}"component": "bell",/);
  assert.deepEqual(problems(text.replace(/\n$/, "")), ["rows.json is not byte for byte what rows.ts writes"]);
  assert.deepEqual(problems(JSON.stringify(JSON.parse(text))), ["rows.json is not byte for byte what rows.ts writes"]);
  assert.deepEqual(problems(text.replace('"bound": 4', '"bound": 5')), ["rows.json: the checksum does not match the content, so something other than rows.ts changed the file"]);
  assert.match(problems(text.replace('"bound": 4,', '"bound": 4, "bound": 4,'))[0] ?? "", /duplicate key "bound"/);
  assert.deepEqual(problems("[]"), ["rows.json is not a JSON object"]);
});

test("refused: the record's own keys, the component, the bound and the two types", () => {
  assert.deepEqual(problems(resealed(RECORD, (v) => (v["extra"] = 1))), ["rows.json: unknown key extra"]);
  assert.deepEqual(problems(resealed(RECORD, (v) => (v["factory"] = 2))), ["rows.json: factory must be 1"]);
  assert.deepEqual(parseRows(renderRows(RECORD), "other").ok, false);
  assert.match(problems(resealed(RECORD, (v) => (v["component"] = "other"))).join(), /component must be bell/);
  for (const bound of [0, 9, 4.5, "4"]) assert.deepEqual(problems(resealed(RECORD, (v) => (v["bound"] = bound))), ["rows.json: bound must be a whole number from 1 to 8"], String(bound));
  assert.match(problems(resealed(RECORD, (v) => (v["callType"] = "Spec.Call; #eval"))).join(), /callType must be a Lean name/);
  assert.match(problems(resealed(RECORD, (v) => (v["rows"] = {}))).join(), /rows must be a list/);
  assert.match(problems(resealed(RECORD, (v) => (v["witnesses"] = null))).join(), /witnesses must be a list/);
  assert.match(problems(resealed(RECORD, (v) => (v["unrowed"] = "none"))).join(), /unrowed must be a list/);
});

test("refused: a row whose parts could carry anything but data into Lean", () => {
  const planted: [string, (row: Record<string, unknown>) => void, RegExp][] = [
    ["an unknown key", (row) => (row["why"] = "the shortest forbidden behaviour"), /rows\[0\] has an unknown key why/],
    ["a missing key", (row) => delete row["lean"], /rows\[0\] lacks the key lean/],
    ["a number out of order", (row) => (row["id"] = 3), /rows\[0\]\.id must be 1/],
    ["another origin", (row) => (row["origin"] = "agent"), /origin must be generated or person/],
    ["a flag that is not a name", (row) => (row["world"] = [["pressed ; x", true]]), /world is not a list of \[flag, value\]/],
    ["a flag named calls", (row) => (row["world"] = [["calls", true]]), /world is not a list/],
    ["a flag given twice", (row) => (row["world"] = [["pressed", true], ["pressed", false]]), /world is not a list/],
    ["a flag value that is code", (row) => (row["world"] = [["pressed", "(by sorry)"]]), /world is not a list/],
    ["a call of another type", (row) => (row["calls"] = ["Impl.press"]), /calls and answers must be lists of constructors of Spec\.Call and Spec\.Response/],
    ["a call that is a term", (row) => (row["calls"] = ["Spec.Call.press ++ x"]), /constructors of Spec\.Call/],
    ["an answer of the call type", (row) => (row["answers"] = ["Spec.Call.press"]), /constructors of Spec\.Call and Spec\.Response/],
    ["one answer too many", (row) => (row["answers"] = ["Spec.Response.ring", "Spec.Response.ring"]), /one answer per call/],
  ];
  for (const [what, change, pattern] of planted) assert.match(problems(resealed(RECORD, (v) => change(rowAt(v, 0)))).join("; "), pattern, what);
  const long = resealed(RECORD, (v) => {
    v["bound"] = 1;
    rowAt(v, 0)["calls"] = ["Spec.Call.press", "Spec.Call.press"];
    rowAt(v, 0)["answers"] = ["Spec.Response.ring", "Spec.Response.ring"];
  });
  assert.match(problems(long).join(), /rows\[0\] has more calls than the bound/);
});

test("refused: an answer, a choice or an approval without rows that does not say who, or whether it was a draft", () => {
  const planted: [string, (v: Record<string, unknown>) => void, RegExp][] = [
    ["a verdict word other than the two", (v) => (rowAt(v, 0)["answer"] = { says: "maybe", by: "x", draft: false }), /rows\[0\]\.answer is not \{says, by, draft\}/],
    ["no name", (v) => (rowAt(v, 0)["answer"] = { says: "allowed", by: "", draft: false }), /rows\[0\]\.answer\.by is empty/],
    ["a name of two lines", (v) => (rowAt(v, 0)["answer"] = { says: "allowed", by: "a\nb", draft: false }), /rows\[0\]\.answer\.by holds a control character/],
    ["no draft mark", (v) => (rowAt(v, 0)["answer"] = { says: "allowed", by: "x" }), /rows\[0\]\.answer is not/],
    ["a choice without the verdict it was about", (v) => (rowAt(v, 1)["resolution"] = { choice: "keep-lean", by: "x", draft: false }), /rows\[1\]\.resolution is not \{choice, leanSaid, by, draft\}/],
    ["a choice about a verdict the answer agrees with", (v) => (rowAt(v, 1)["resolution"] = { choice: "keep-lean", leanSaid: "forbidden", by: "x", draft: false }), /rows\[1\] has a choice about a verdict its answer agrees with/],
    ["a choice and no answer", (v) => {
      rowAt(v, 1)["answer"] = null;
      rowAt(v, 1)["lean"] = null;
      rowAt(v, 1)["resolution"] = { choice: "keep-lean", leanSaid: "allowed", by: "x", draft: false };
    }, /rows\[1\] has a choice and no answer/],
    ["an approval without rows of no goal", (v) => (v["unrowed"] = [{ goal: 0, by: "x", draft: false }]), /unrowed\[0\] is not \{goal, by, draft\}/],
    ["an approval without rows by nobody", (v) => (v["unrowed"] = [{ goal: 1, by: " ", draft: false }]), /unrowed\[0\]\.by/],
    ["the same goal twice", (v) => (v["unrowed"] = [{ goal: 2, by: "x", draft: false }, { goal: 1, by: "x", draft: false }]), /unrowed must name each goal once, in increasing order/],
  ];
  for (const [what, change, pattern] of planted) assert.match(problems(resealed(RECORD, change)).join("; "), pattern, what);
});

test("refused: a hint that is not one Lean's proof can be built from, and a witness that is not a table", () => {
  const planted: [string, (v: Record<string, unknown>) => void, RegExp][] = [
    ["another verdict", (v) => (rowAt(v, 1)["lean"] = { verdict: "proven" }), /rows\[1\]\.lean\.verdict must be forbidden, allowed or undecided/],
    ["a forbidden hint without a world", (v) => (rowAt(v, 1)["lean"] = { verdict: "forbidden", goal: 1, prefix: 1 }), /rows\[1\]\.lean lacks the key world/],
    ["a prefix longer than the row", (v) => (rowAt(v, 1)["lean"] = { verdict: "forbidden", goal: 1, prefix: 2, world: [] }), /prefix must be a whole number from 0 to the row's length/],
    ["no goal", (v) => (rowAt(v, 1)["lean"] = { verdict: "forbidden", goal: 0, prefix: 1, world: [] }), /lean\.goal must be a goal number/],
    ["one more call that is a term", (v) => (rowAt(v, 1)["lean"] = { verdict: "forbidden", goal: 1, prefix: 1, world: [], next: { call: "x y", answers: [], worlds: [] } }), /lean\.next names a call or an answer/],
    ["one more call with too few worlds", (v) => (rowAt(v, 1)["lean"] = { verdict: "forbidden", goal: 1, prefix: 1, world: [], next: { call: "Spec.Call.press", answers: ["Spec.Response.ring"], worlds: [] } }), /lean\.next\.worlds must hold one list/],
    ["a witness that is not there", (v) => (rowAt(v, 0)["lean"] = { verdict: "allowed", witness: 2 }), /lean\.witness must name one of the 1 witnesses/],
    ["an undecided hint with more", (v) => (rowAt(v, 0)["lean"] = { verdict: "undecided", witness: 1 }), /lean has an unknown key witness/],
    ["a witness out of order", (v) => ((v["witnesses"] as Record<string, unknown>[])[0] = { ...(v["witnesses"] as Record<string, unknown>[])[0], id: 2 }), /witnesses\[0\] is not a table/],
    ["a witness step to a term", (v) => ((v["witnesses"] as Record<string, unknown>[])[0] = { id: 1, table: [[0, "Spec.Call.press", 1, "fun _ => x"]], sink: [2, "Spec.Response.ring"] }), /witnesses\[0\] is not a table/],
  ];
  for (const [what, change, pattern] of planted) assert.match(problems(resealed(RECORD, change)).join("; "), pattern, what);
  // A forbidden row decided through one more call holds the row's whole length.
  const next = { verdict: "forbidden", goal: 1, prefix: 0, world: [], next: { call: "Spec.Call.press", answers: ["Spec.Response.ring", "Spec.Response.silent"], worlds: [[], []] } };
  assert.match(problems(resealed(RECORD, (v) => (rowAt(v, 1)["lean"] = next))).join(), /prefix must be the row's length when the row is decided through one more call/);
});

test("blind: while a row is unanswered the record holds no verdict, and no witness from which one could be read", () => {
  const open = unanswered();
  assert.equal(parseRows(renderRows(open), "bell").ok, true);
  const oneAnswered: RowsRecord = { ...open, rows: open.rows.map((row, i) => (i === 0 ? { ...row, answer: { says: "allowed", by: "p", draft: false } } : row)) };
  assert.equal(parseRows(renderRows(oneAnswered), "bell").ok, true);
  const withHint: RowsRecord = { ...oneAnswered, rows: oneAnswered.rows.map((row, i) => (i === 0 ? { ...row, lean: { verdict: "undecided" } } : row)) };
  assert.deepEqual(problems(renderRows(withHint)), ["rows.json: a row is unanswered while the record holds Lean's verdict on another row or a witness, which would show a verdict before the answer"]);
  const withWitness: RowsRecord = { ...oneAnswered, witnesses: BELL_ROWS.witnesses };
  assert.deepEqual(problems(renderRows(withWitness)), ["rows.json: a row is unanswered while the record holds Lean's verdict on another row or a witness, which would show a verdict before the answer"]);
  // A hint on a row nobody answered is refused on its own.
  const hinted = resealed(RECORD, (v) => (rowAt(v, 0)["answer"] = null));
  assert.match(problems(hinted).join(), /rows\[0\] carries Lean's verdict and no answer/);
  // What generate and add leave behind.
  const cleared = withoutVerdicts(RECORD);
  assert.deepEqual(cleared.witnesses, []);
  assert.equal(cleared.rows.every((row) => row.lean === null), true);
  assert.equal(parseRows(renderRows(cleared), "bell").ok, true);
});

test("the answer that counts: the person's, or after keep-lean the verdict Lean gave when they chose, never a later one", () => {
  const row = BELL_ROWS.rows[0] as Row;
  assert.equal(effectiveSays(row), "allowed");
  assert.equal(effectiveSays({ ...row, answer: null }), null);
  const kept: Row = { ...row, resolution: { choice: "keep-lean", leanSaid: "forbidden", by: "p", draft: false }, lean: { verdict: "allowed", witness: 1 } };
  assert.equal(effectiveSays(kept), "forbidden");
  const changed: Row = { ...row, resolution: { choice: "change-lean", leanSaid: "forbidden", by: "p", draft: false } };
  assert.equal(effectiveSays(changed), "allowed");
});

test("the goals rows clear, and the drafts in words", () => {
  const withUnrowed: FrozenRows = { ...BELL_ROWS, unrowed: [{ goal: 2, by: "p", draft: true }] };
  assert.deepEqual(rowedGoals([1, 2, 3], withUnrowed), [1, 3]);
  assert.equal(draftWords(BELL_ROWS), null);
  const drafted: FrozenRows = { ...withUnrowed, rows: BELL_ROWS.rows.map((row, i) => (i < 2 ? { ...row, answer: row.answer === null ? null : { ...row.answer, draft: true } } : row)) };
  assert.equal(draftWords(drafted), "2 answers and 1 approval without rows are an agent's draft, not a person's");
  assert.equal(draftWords({ ...BELL_ROWS, unrowed: [{ goal: 1, by: "p", draft: true }] }), "1 approval without rows is an agent's draft, not a person's");
  assert.equal(rowsShape({}, "x").rows, null);
});

test("the record is read from the folder and written so that the reader accepts what was written", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    assert.deepEqual(readRows(dir, "bell"), { ok: true, value: null });
    assert.equal(writeRows(dir, RECORD), null);
    const read = readRows(dir, "bell");
    assert.equal(read.ok && renderRows(read.value as RowsRecord), renderRows(RECORD));
    // A record the reader would refuse is not written.
    const blindBroken: RowsRecord = { ...unanswered(), witnesses: BELL_ROWS.witnesses };
    assert.match(writeRows(dir, blindBroken) ?? "", /^the record would not be readable, so nothing was written: rows\.json: a row is unanswered/);
    assert.equal(checksumOf({ a: 1 }).length, 64);
  });
});
