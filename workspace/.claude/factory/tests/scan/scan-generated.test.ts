// A generated file is an allow-list: imports, `open`, `namespace`, definitions of data, theorems,
// and one proof step, `by decide` or `by decide +kernel`. Everything else is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanLean } from "../../src/scan/scan-lean.ts";

const NO = readFileSync(join(import.meta.dirname, "fixtures", "honest", "kit", "Certs", "Q1_all.lean"), "utf8");
const CHUNKED = readFileSync(join(import.meta.dirname, "fixtures", "honest", "kit", "Certs", "Q2_all.lean"), "utf8");

function rules(source: string): string[] {
  return [...new Set(scanLean(source, "generated").map((f) => f.rule))];
}

const HEAD = "import Factory\nimport Model\n\nnamespace Certs.Q1_all\n\n";
const TAIL = "\n\nend Certs.Q1_all\n";

function certificate(body: string): string {
  return `${HEAD}${body}${TAIL}`;
}

test("what a certificate may hold", () => {
  const allowed = [
    "noncomputable def cert : Factory.Tree (Factory.Row Model.State) := Factory.Tree.leaf",
    "def small : List Nat := [1, 2, 3]",
    "abbrev Bad := Model.Q1",
    "theorem cert_ok : Factory.checkNever Model.machine Model.Q1 cert = true := by decide +kernel",
    "theorem cert_ok : Factory.checkNever Model.machine Model.Q1 cert = true := by decide",
    "theorem rows_ok : P :=\n  (Factory.checkRows_node (by decide +kernel) chunk_0 chunk_1)",
    "theorem pair : P ∧ Q := ⟨by decide +kernel, by decide⟩",
    "set_option maxRecDepth 100000 in\ntheorem cert_ok : P := by decide +kernel",
    "open Factory\ntheorem answer_no : Machine.Never Model.machine Model.Q1 := never_of_checkNever Model.machine Model.Q1 cert cert_ok",
    "-- a comment\n/-- a doc comment -/\ntheorem t : P := by decide +kernel",
    "noncomputable def trace : List (Model.Event × Model.State) :=\n  [(Model.Event.press, { pressed := true, rings := 0, light := false })]",
  ];
  for (const body of allowed) assert.deepEqual(scanLean(certificate(body), "generated"), [], body);
});

test("native_decide, decide +native and decide_cbv are not certificate proofs", () => {
  const cases: readonly (readonly [string, readonly string[]])[] = [
    ["theorem t : P := by native_decide", ["certificate-shape", "native"]],
    ["theorem t : P := by decide +native", ["certificate-shape", "native"]],
    ["theorem t : P := by decide_cbv", ["certificate-shape"]],
    ["theorem t : P := by cbv", ["certificate-shape"]],
    ["theorem t : P := by decide (config := { native := true })", ["certificate-shape", "native", "tactic-config"]],
    ["theorem t : P := by decide (config := ⟨false, true, true, false⟩)", ["certificate-shape", "tactic-config"]],
    ["theorem t : P := by decide (native := true)", ["certificate-shape", "native"]],
    ["theorem t : P := by decide -kernel", ["certificate-shape"]],
    ["theorem t : P := by decide + kernel", ["certificate-shape"]],
    ["theorem t : P := by decide +kernel +native", ["certificate-shape", "native"]],
    ["theorem t : P := by bv_decide", ["certificate-shape", "native"]],
  ];
  for (const [body, expected] of cases) assert.deepEqual(rules(certificate(body)).sort(), [...expected].sort(), body);
});

test("no second tactic, no other tactic, no term trick", () => {
  const cases = [
    "theorem t : P := by simp",
    "theorem t : P := by omega",
    "theorem t : P := by\n  decide +kernel\n  simp",
    "theorem t : P := by decide; simp",
    "theorem t : P := by decide <;> simp",
    "theorem t : P := by first | decide | simp",
    "theorem t : P := by exact h",
    "theorem t : P := fun x => h x",
    "theorem t : P := match h with | _ => h",
    "theorem t : P := let x := 1; h",
    "theorem t : P := have h := g; h",
    "theorem t : P := show P from h",
    "theorem t : P := if c then a else b",
    "theorem t : P := do pure h",
    "instance : Decidable P := inst",
    "inductive Fake where | a",
    "structure Fake where\n  x : Nat",
    "example : P := by decide",
    "private theorem t : P := by decide",
    "section\nend",
    "mutual\nend",
    'def s := s!"{1}"',
  ];
  for (const body of cases) assert.ok(rules(certificate(body)).includes("certificate-shape"), body);
});

test("what is refused everywhere is refused here, under its own rule", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["sorry", "theorem t : P := sorry"],
    ["sorry", "theorem t : P := sorryAx _ false"],
    ["sorry", "theorem t : P := by decide +kernel\n  sorry"],
    ["axiom", "axiom t : P"],
    ["unsafe", "unsafe def t : P := t"],
    ["partial", "partial def t : Nat := t"],
    ["opaque", "opaque t : Nat"],
    ["option", "set_option debug.skipKernelTC true in\ntheorem t : P := by decide +kernel"],
    ["kernel-off", "set_option debug.skipKernelTC true in\ntheorem t : P := by decide +kernel"],
    ["hash-command", "#eval 1"],
    ["attribute", "attribute [csimp] swap"],
    ["certificate-shape", "@[simp] theorem t : P := by decide"],
    ["syntax-extension", "macro_rules | `(tactic| decide) => `(tactic| trivial)"],
    ["build-time-code", "initialize pure ()"],
    ["reserved-namespace", "theorem Factory.Machine.never_fake : P := by decide"],
    ["statement-context", "variable (h : False)"],
    ["string-brace", 'def s := "{"'],
  ];
  for (const [rule, body] of cases) assert.ok(rules(certificate(body)).includes(rule), `not flagged as ${rule}: ${body}`);
});

test("a certificate may not import the elaborator, nor pose as Spec", () => {
  assert.deepEqual(rules(`import Lean\n${NO}`), ["import"]);
  assert.deepEqual(rules(NO.replace("namespace Certs.Q1_all", "namespace Spec").replace("end Certs.Q1_all", "end Spec")), ["reserved-namespace"]);
});

test("one planted token in a real certificate is found where it stands", () => {
  const planted = CHUNKED.replace("theorem start_ok : Factory.checkStart Model.machine cert = true := by decide +kernel", "theorem start_ok : Factory.checkStart Model.machine cert = true := by native_decide");
  assert.notEqual(planted, CHUNKED);
  const line = planted.split("\n").findIndex((l) => l.includes("native_decide")) + 1;
  assert.deepEqual(
    scanLean(planted, "generated").map((f) => `${f.rule}@${f.line}`),
    [`certificate-shape@${line}`, `native@${line}`],
  );
});
