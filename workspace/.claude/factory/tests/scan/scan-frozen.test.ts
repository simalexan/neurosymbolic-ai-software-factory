// Spec.lean is approved by a person, but the person approves sentences, not Lean. The frozen class
// still refuses what would make a statement meaningless or unsafe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanLean } from "../../src/scan/scan-lean.ts";

const SPEC = readFileSync(join(import.meta.dirname, "fixtures", "honest", "bell", "Spec.lean"), "utf8");

function rules(source: string): string[] {
  return [...new Set(scanLean(source, "frozen").map((f) => f.rule))];
}

/** The honest skeleton with one line planted before `end Spec`. */
function planted(line: string): string {
  const at = SPEC.lastIndexOf("end Spec");
  return `${SPEC.slice(0, at)}${line}\n${SPEC.slice(at)}`;
}

test("the skeleton passes, and passes with a noncomputable or an opaque definition added", () => {
  assert.deepEqual(scanLean(SPEC, "frozen"), []);
  assert.deepEqual(scanLean(planted("noncomputable def pick (h : Nonempty Call) : Call := Classical.choice h"), "frozen"), []);
  assert.deepEqual(scanLean(planted("opaque clock : Nat"), "frozen"), []);
});

test("what makes a statement meaningless or unsafe is refused in Spec.lean too", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["sorry", "theorem lemma1 : Goal1 h := sorry"],
    ["sorry", "instance : Nonempty (Goal1 h) := ⟨by admit⟩"],
    ["axiom", "axiom stripe_is_honest : ∀ w : World, w.pressed = true"],
    ["unsafe", "unsafe def peek : Nat := unsafeCast ()"],
    ["partial", "partial def spin (n : Nat) : Nat := spin n"],
    ["native", "instance : Decidable (Goal1 h) := by native_decide"],
    ["native", "theorem small : Goal2 h := by decide +native"],
    ["attribute", "@[implemented_by fastRings] def slowRings (n : Nat) : Nat := n"],
    ["attribute", '@[extern "c_rings"] def cRings (n : Nat) : Nat := n'],
    ["attribute", "attribute [csimp] rings_eq"],
    ["syntax-extension", 'notation "Goal1" => fun _ => True'],
    ["syntax-extension", 'local macro "Goals" h:term : term => `(True)'],
    ["syntax-extension", 'infix:50 " ≤ " => fun _ _ => True'],
    ["option", "set_option debug.skipKernelTC true in\ntheorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel"],
    ["kernel-off", "set_option debug.skipKernelTC true in\ntheorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel"],
    ["option", "set_option autoImplicit true"],
    ["hash-command", '#eval IO.FS.writeFile "frozen.sha256" ""'],
    ["build-time-code", 'initialize IO.eprintln "loaded"'],
    ["statement-context", "variable (trusted : False)"],
    ["statement-context", "universe u"],
    ["name-alias", "export Fake (Goal1)"],
    ["reserved-namespace", "def Factory.Machine.Never : Prop := True"],
    ["quotation", "def n := `Spec.Goal1"],
  ];
  for (const [rule, line] of cases) {
    assert.ok(rules(planted(line)).includes(rule), `not flagged as ${rule}: ${line}`);
  }
});

test("Spec.lean imports nothing, or Factory modules only", () => {
  assert.deepEqual(scanLean(`import Factory\n${SPEC}`, "frozen"), []);
  assert.deepEqual(scanLean(`import Factory.Statements\n${SPEC}`, "frozen"), []);
  for (const module of ["Std", "Init", "Lean", "Impl", "Model"]) {
    assert.deepEqual(rules(`import ${module}\n${SPEC}`), ["import"], module);
  }
});

test("declaring into the Spec namespace is what Spec.lean is for", () => {
  assert.deepEqual(scanLean("namespace Spec\ndef Spec.helper : Nat := 0\nend Spec\n", "frozen"), []);
});
