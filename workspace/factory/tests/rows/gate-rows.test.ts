// The gate's part in rows, without Lean: the obligations it builds from approval.json and the
// manifest, the Rows.lean it renders, and its `rows` check, by the rule of outcome.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bothExpression, proofRequest, rowsObligations } from "../../src/gate/audit-request.ts";
import { rowsCheck } from "../../src/gate/outcome.ts";
import { renderRowsModule, rowsAtLine } from "../../src/rows/lean.ts";
import { rowConstructors, rowsToProve } from "../../src/rows/gate.ts";
import type { FrozenRows } from "../../src/rows/record.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import type { Check } from "../../src/types.ts";
import { MANIFEST, PROOF_CONTEXT, WRONG } from "../gate/samples.ts";
import { BELL_ROW_LINES, BELL_ROWS, BELL_WORLD_FIELDS } from "./samples.ts";

const HEAD = ["Spec.Handler", "Spec.Call", "Spec.Response", "Spec.Handler.State", "Spec.Handler.init", "Spec.Handler.step"];
const ok = (id: string): Check => ({ id, ok: true, detail: "" });
const bad = (id: string): Check => ({ id, ok: false, detail: "" });
const ALL_PASS = BELL_ROW_LINES.map(ok);
const APPROVED = { state: "rows", rows: BELL_ROWS } as const;

test("decides:<n> per goal rows clear, and row:<k> per frozen row, forbidden by its goal or allowed meeting every goal rows clear", () => {
  const obligations = rowsObligations(MANIFEST, BELL_ROWS);
  assert.deepEqual(obligations.map((o) => `${o.id} ${o.theorem} ${o.module ?? ""} ${o.optional}`), [
    "decides:1 Check.goal1 Check false",
    "decides:2 Check.goal2 Check false",
    "row:1 Rows.row_1 Rows false",
    "row:2 Rows.row_2 Rows false",
    "row:3 Rows.row_3 Rows false",
    "row:4 Rows.row_4 Rows false",
  ]);
  assert.deepEqual(obligations[0]?.type, { app: ["Factory.Decides", HEAD[0], "Check.World", ...HEAD.slice(1, 3), ...HEAD.slice(3), "Check.World.calls", "Check.allowed", "Check.ok1", "Spec.Goal1"] });
  assert.deepEqual(obligations[3]?.type, { app: ["Factory.Forbids", ...HEAD, "Spec.Goal1", "Rows.calls_2", "Rows.answers_2"] });
  assert.deepEqual(obligations[2]?.type, {
    app: ["Factory.AllowedUpTo", HEAD[0], "Check.World", ...HEAD.slice(1, 3), ...HEAD.slice(3), "Check.World.calls", "Check.allowed", { app: ["Factory.both", "Check.World", "Spec.Response", "Check.ok1", "Check.ok2"] }, "Rows.bound", "Rows.calls_1", "Rows.answers_1"],
  });
  assert.deepEqual(bothExpression([1, 2, 3], "R"), { app: ["Factory.both", "Check.World", "R", "Check.ok1", { app: ["Factory.both", "Check.World", "R", "Check.ok2", "Check.ok3"] }] });
  // The request: Check may import Spec only, Rows Spec and Check; every call and answer a row names is a spec constant.
  const request = proofRequest(MANIFEST, WRONG, { ...PROOF_CONTEXT, componentModules: [...PROOF_CONTEXT.componentModules, "Check", "Rows"] }, BELL_ROWS);
  assert.deepEqual(request.importRules, [
    { module: "Bridge", mayImport: ["Spec"] },
    { module: "Check", mayImport: ["Spec"] },
    { module: "Rows", mayImport: ["Spec", "Check"] },
  ]);
  assert.deepEqual(request.specConstants.slice(-4), ["Spec.Call.noise", "Spec.Call.press", "Spec.Response.ring", "Spec.Response.silent"]);
});

test("partial: a goal approved without rows has no decides line, and an allowed row meets the checks of the others only", () => {
  const partial: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.filter((row) => row.id <= 3), unrowed: [{ goal: 2, by: "Ada", draft: false }] };
  const obligations = rowsObligations(MANIFEST, partial);
  assert.deepEqual(obligations.map((o) => o.id), ["decides:1", "row:1", "row:2", "row:3"]);
  const allowed = obligations.find((o) => o.id === "row:1")?.type;
  assert.ok(allowed !== undefined && typeof allowed === "object" && "app" in allowed);
  if (allowed !== undefined && typeof allowed === "object" && "app" in allowed) assert.equal(allowed.app[10], "Check.ok1");
  // A forbidden row of a goal approved without rows is not decided again.
  assert.deepEqual(rowsToProve(MANIFEST, { ...BELL_ROWS, unrowed: [{ goal: 2, by: "Ada", draft: false }] }).map(({ row }) => row.id), [1, 2, 3]);
  // Every goal without rows: nothing to decide, nothing to tie.
  assert.deepEqual(rowsObligations(MANIFEST, { ...BELL_ROWS, rows: [], witnesses: [], unrowed: [{ goal: 1, by: "Ada", draft: false }, { goal: 2, by: "Ada", draft: false }] }), []);
});

test("only rows whose answer that counts agrees with the frozen hint are decided again; the statement is the answer's", () => {
  const disagreeing: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.map((row) => (row.id === 2 && row.answer !== null ? { ...row, answer: { ...row.answer, says: "allowed" } } : row)) };
  assert.deepEqual(rowsToProve(MANIFEST, disagreeing).map(({ row }) => row.id), [1, 3, 4]);
  const kept: FrozenRows = { ...disagreeing, rows: disagreeing.rows.map((row) => (row.id === 2 ? { ...row, resolution: { choice: "keep-lean", leanSaid: "forbidden", by: "Ada", draft: false } } : row)) };
  assert.deepEqual(rowsToProve(MANIFEST, kept).map(({ row }) => row.id), [1, 2, 3, 4]);
  assert.deepEqual(rowConstructors(BELL_ROWS, rowsToProve(MANIFEST, BELL_ROWS)), ["Spec.Call.noise", "Spec.Call.press", "Spec.Response.ring", "Spec.Response.silent"]);
});

test("Rows.lean: one theorem per row with the statement the gate requires, and the lines of each, scanned as a written file", () => {
  const rendered = renderRowsModule(MANIFEST, BELL_ROWS, rowsToProve(MANIFEST, BELL_ROWS), [1, 2]);
  assert.deepEqual(scanLean(rendered.text, "written"), []);
  assert.match(rendered.text, /^import Spec\nimport Check\nimport Factory\n/);
  assert.match(rendered.text, /^def bound : Nat := 4$/m);
  assert.match(rendered.text, /^theorem row_2 : Factory\.Forbids Spec\.Handler Spec\.Call Spec\.Response Spec\.Handler\.State Spec\.Handler\.init Spec\.Handler\.step Spec\.Goal1 Rows\.calls_2 Rows\.answers_2 :=$/m);
  assert.match(rendered.text, /^ {2}Factory\.forbids_of_prefix Check\.goal1 Rows\.calls_2 Rows\.answers_2 1 \(\{ calls := \[Spec\.Call\.press\], pressed := true \} : Check\.World\)/m);
  assert.match(rendered.text, /^theorem row_1 : Factory\.AllowedUpTo .* \(Factory\.both Check\.World Spec\.Response Check\.ok1 Check\.ok2\) Rows\.bound Rows\.calls_1 Rows\.answers_1 :=$/m);
  assert.match(rendered.text, /^def witness_1 : Spec\.Handler :=$/m);
  const lines = rendered.text.split("\n");
  const at = lines.findIndex((line) => line.startsWith("theorem row_2 ")) + 1;
  assert.deepEqual(rowsAtLine(rendered, rowsToProve(MANIFEST, BELL_ROWS), at), [2]);
  const witnessAt = lines.findIndex((line) => line.startsWith("def witness_1 ")) + 1;
  assert.deepEqual(rowsAtLine(rendered, rowsToProve(MANIFEST, BELL_ROWS), witnessAt).sort(), [1, 3]);
});

test("the rows check: every row decided again as answered, each goal's check tied to its goal, the clearing rule, the flags' names", () => {
  const green = rowsCheck(MANIFEST, ALL_PASS, APPROVED, new Map(), BELL_WORLD_FIELDS);
  assert.equal(green.ok, true);
  assert.equal(green.detail, "4 of 4 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 1 forbidden by it, rows 2 and 1 on either side of its line; goal 2: 1 forbidden by it, rows 4 and 3 on either side of its line; answered by the person");
  // A goal changed after the freeze: the row's proof no longer compiles, the gate left it out, and its obligation fails.
  const weakened = rowsCheck(MANIFEST, [...ALL_PASS.filter((line) => line.id !== "obligation:row:2"), bad("obligation:row:2")], APPROVED, new Map([[2, "Rows.lean:31: the kernel refused"]]), BELL_WORLD_FIELDS);
  assert.equal(weakened.ok, false);
  assert.equal(weakened.detail, '2 problems: row 2 "pressed; press -> silent": the person answered forbidden at the freeze, and Lean no longer shows it forbidden by goal 1 (Rows.lean:31: the kernel refused); goal 1 has no row it forbids');
  const untied = rowsCheck(MANIFEST, [...ALL_PASS.filter((line) => line.id !== "obligation:decides:2"), bad("obligation:decides:2")], APPROVED, new Map(), BELL_WORLD_FIELDS);
  assert.equal(untied.detail, "1 problem: the check of goal 2 is not tied to goal 2 (obligation:decides:2)");
  const misnamed = rowsCheck(MANIFEST, ALL_PASS, APPROVED, new Map(), ["calls", "wasPressed"]);
  assert.equal(misnamed.detail, "1 problem: the flag pressed of Check.World is not a field of Spec's World (calls, wasPressed)");
  assert.deepEqual(rowsCheck(MANIFEST, ALL_PASS, { state: "unread" }, new Map(), BELL_WORLD_FIELDS), { id: "rows", ok: false, detail: "not run: approval failed" });
});

test("the rows check says who answered, which goals were approved without rows, and where the Lean was kept after a mismatch", () => {
  const drafted: FrozenRows = {
    ...BELL_ROWS,
    rows: BELL_ROWS.rows.map((row) => (row.id === 2 && row.answer !== null ? { ...row, answer: { says: "allowed", by: "a rehearsal", draft: true }, resolution: { choice: "keep-lean", leanSaid: "forbidden", by: "a rehearsal", draft: true } } : row)),
  };
  const kept = rowsCheck(MANIFEST, ALL_PASS, { state: "rows", rows: drafted }, new Map(), BELL_WORLD_FIELDS);
  assert.equal(kept.ok, true);
  assert.match(kept.detail, /; answered by the person; a rehearsal \(1 of 4 answers are an agent's draft, not a person's\); the Lean was kept after a mismatch on row 2 \(keep-lean by a rehearsal \(an agent's draft\)\)$/);
  const partial: FrozenRows = { ...BELL_ROWS, rows: BELL_ROWS.rows.filter((row) => row.id !== 4), unrowed: [{ goal: 2, by: "Ada", draft: false }] };
  const lines = [ok("obligation:decides:1"), ok("obligation:row:1"), ok("obligation:row:2"), ok("obligation:row:3")];
  const without = rowsCheck(MANIFEST, lines, { state: "rows", rows: partial }, new Map(), BELL_WORLD_FIELDS);
  assert.equal(without.ok, true);
  assert.match(without.detail, /; goal 2: approved without rows by Ada; answered by the person$/);
  const none: FrozenRows = { ...BELL_ROWS, rows: [], witnesses: [], unrowed: [{ goal: 1, by: "Ada", draft: false }, { goal: 2, by: "Ada", draft: false }] };
  assert.equal(rowsCheck(MANIFEST, [], { state: "rows", rows: none }, new Map(), BELL_WORLD_FIELDS).detail, "no row is decided by Lean: every goal is approved without rows; goal 1: approved without rows by Ada; goal 2: approved without rows by Ada; answered by nobody");
});
