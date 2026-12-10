// What a model may print into a certificate: plain data on one line, as one argument.
import assert from "node:assert/strict";
import { test } from "node:test";
import { leanRecord, termProblem } from "../../src/evidence/lean-term.ts";

const ACCEPTED = [
  "Model.Event.press",
  "Model.start",
  "0",
  "42",
  "{ pressed := true, rings := 0, light := false }",
  "(Model.State.mk true 0 false)",
  "⟨true, 0, false⟩",
  "{ phase := Model.Phase.paid, seen := [Model.Id.a, Model.Id.b], last := some Model.Id.a, pair := (1, true) }",
  "{ phase := .paid, balance := (-3 : Int) }",
  "(Model.Event.pay 5)",
  "[1, 2, 3]",
  "(-3)",
  "{ inner := { x := 1 }, name' := x_1 }",
  // After a dot a keyword is an ordinary constructor name.
  "Model.Event.open",
  "{ last := .return, door := Model.Door.open }",
];

const REFUSED: readonly (readonly [string, RegExp])[] = [
  ["", /empty/],
  [" Model.start", /starts or ends with a space/],
  ["Model.start ", /starts or ends with a space/],
  ["{ a := 1 }\n", /starts or ends with a space/],
  ["{ a := 1,\n b := 2 }", /character outside plain data/],
  ["{ a := 1,\tb := 2 }", /character outside plain data/],
  ['{ name := "x" }', /character outside plain data/],
  ["{ a := 1 } /- note -/", /character outside plain data/],
  ["{ a := 1 + 1 }", /character outside plain data/],
  ["{ a := fun x => x }", /character outside plain data/],
  ["{ a := 1 } -- note", /minus sign/],
  ["{ a := 1 - 2 }", /minus sign/],
  ["{ a :=  1 }", /two spaces/],
  ["{ a := (1 }", /brackets do not match/],
  ["{ a := 1 ]", /brackets do not match/],
  ["{ a := 1", /brackets do not match/],
  ["a := 1 }", /brackets do not match/],
  ["Model.State.mk true 0", /one name, one number or one bracketed group/],
  ["(a) (b)", /one name, one number or one bracketed group/],
  ["{ a := 1 } { b := 2 }", /one name, one number or one bracketed group/],
  ["-3", /one name, one number or one bracketed group/],
  ["(by decide)", /Lean keyword by/],
  ["{ a := sorry }", /Lean keyword sorry/],
  ["(sorryAx Model.State)", /names sorryAx/],
  ["{ a := _root_.sorryAx Nat }", /names sorryAx/],
  ["(let x := 1 in x)", /Lean keyword let/],
  ["{ s with a := 1 }", /Lean keyword with/],
  ["(if a then b else c)", /Lean keyword if/],
  ["{ a := 0.5 }", /neither a name nor a whole number/],
  ["{ a := 'x' }", /neither a name nor a whole number/],
  ["{ a := Model. }", /neither a name nor a whole number/],
  ["{ a := 1x }", /neither a name nor a whole number/],
];

test("plain data is accepted", () => {
  for (const term of ACCEPTED) assert.equal(termProblem(term), null, term);
});

test("planted: text that could change the file around it is refused, with the reason", () => {
  for (const [term, reason] of REFUSED) assert.match(termProblem(term) ?? "accepted", reason, JSON.stringify(term));
});

test("a value that is not a string is refused", () => {
  for (const value of [undefined, null, 3, { a: 1 }, ["x"]]) assert.equal(termProblem(value), "it is not a string");
});

test("leanRecord prints a structure instance in the order the fields are written", () => {
  assert.equal(leanRecord({ pressed: true, rings: 0, light: false }), "{ pressed := true, rings := 0, light := false }");
  assert.equal(leanRecord({ phase: "Model.Phase.paid", seen: 2 }), "{ phase := Model.Phase.paid, seen := 2 }");
  assert.equal(termProblem(leanRecord({ phase: "Model.Phase.paid", seen: 2 })), null);
});

test("leanRecord refuses a number that is not a natural number, and an empty record", () => {
  assert.throws(() => leanRecord({ n: -1 }), RangeError);
  assert.throws(() => leanRecord({ n: 1.5 }), RangeError);
  assert.throws(() => leanRecord({ n: Number.NaN }), RangeError);
  assert.throws(() => leanRecord({}), RangeError);
});
