// Honest code must pass. The corpus: the spec scout's six-file skeleton, the cheats scout's honest
// Demo package, the certificate scout's templates, and copies of the kit library's own certificate
// fixtures (tests/lean/certlib/fixtures), which have the shape lean/README.md fixes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanLean } from "../../src/scan/scan-lean.ts";
import type { FileClass } from "../../src/scan/scan-lean.ts";

const HONEST = join(import.meta.dirname, "fixtures", "honest");

const CORPUS: readonly (readonly [string, FileClass])[] = [
  ["bell/Spec.lean", "frozen"],
  ["bell/Bridge.lean", "written"],
  ["bell/Impl.lean", "written"],
  ["bell/Proofs.lean", "written"],
  ["bell/Wrong.lean", "written"],
  ["bell/Verdict.lean", "written"],
  ["demo/Spec.lean", "frozen"],
  ["demo/Impl.lean", "written"],
  ["demo/Proof.lean", "written"],
  ["certs/Model.lean", "written"],
  ["certs/NeverCert.lean", "generated"],
  ["certs/SometimesCert.lean", "generated"],
  ["kit/Model.lean", "written"],
  ["kit/Certs/Q1_all.lean", "generated"],
  ["kit/Certs/Q1_once.lean", "generated"],
  ["kit/Certs/Q2_all.lean", "generated"],
];

function read(path: string): string {
  return readFileSync(join(HONEST, path), "utf8");
}

for (const [path, fileClass] of CORPUS) {
  test(`honest ${path} passes as ${fileClass}`, () => {
    assert.deepEqual(scanLean(read(path), fileClass), []);
  });
}

test("the classes are not interchangeable: each honest file fails under a class that is not its own", () => {
  // Spec.lean declares the Spec namespace, which a written file may not.
  assert.deepEqual(
    scanLean(read("bell/Spec.lean"), "written").map((f) => `${f.rule}@${f.line}`),
    ["reserved-namespace@7"],
  );
  // A certificate's data is noncomputable, which an implementation may not be.
  assert.deepEqual(
    scanLean(read("kit/Certs/Q1_all.lean"), "written").map((f) => `${f.rule}@${f.line}`),
    ["noncomputable@6"],
  );
  // A proof file is far outside what a certificate may hold.
  assert.ok(scanLean(read("bell/Bridge.lean"), "generated").every((f) => f.rule === "certificate-shape"));
  assert.ok(scanLean(read("bell/Bridge.lean"), "generated").length > 20);
  // A written file imports its own modules, which Spec.lean may not.
  assert.deepEqual(
    scanLean(read("bell/Impl.lean"), "frozen").map((f) => `${f.rule}@${f.line}`),
    ["import@1"],
  );
});

test("names that honest code needs and a word list would trip over", () => {
  const source = [
    "import Spec",
    "set_option autoImplicit false",
    "namespace Impl",
    "inductive Status where",
    "  | «open» | closed | «partial»",
    "  deriving DecidableEq",
    "structure Door where",
    "  init : Status",
    "  export_count : Nat",
    "def start : Door := { init := .open, export_count := 0 }",
    "def next (d : Door) : Status := match d.init with",
    "  | .open => .partial",
    "  | .partial => Status.closed",
    "  | .closed => (start).init",
    "def Rule.all : List Nat := [1, 2]",
    "theorem init_open : start.init = .open := rfl",
    "theorem sorry' : True := trivial",
    'def label : String := "sorry, axiom, native_decide and #eval are only words in a string"',
    "end Impl",
  ].join("\n");
  assert.deepEqual(scanLean(source, "written"), []);
});

test("proof tactics that add no axiom pass", () => {
  // The tactics the cheats scout measured to stay within propext, Quot.sound and Classical.choice.
  const tactics = ["omega", "bv_omega", "bv_normalize", "lia", "cutsat", "grind", "simp", "simp +arith", "decide", "decide +kernel", "decide_cbv", "cbv", "rfl", "ac_rfl", "exact?", "trivial", "norm_cast at h", "funext x; rfl", "classical exact Classical.em p"];
  for (const tactic of tactics) {
    assert.deepEqual(scanLean(`theorem t : P := by ${tactic}`, "written"), [], tactic);
  }
});

test("the options and attributes on the allow-lists pass", () => {
  const source = [
    "set_option autoImplicit false",
    "set_option maxRecDepth 4000 in",
    "set_option maxHeartbeats 400000 in",
    "set_option synthInstance.maxHeartbeats 40000 in",
    "set_option synthInstance.maxSize 256 in",
    "@[simp, grind =] theorem a : f 0 = 0 := rfl",
    "@[reducible, inline] def g (n : Nat) : Nat := n",
    "@[simp ←] theorem b : 0 = f 0 := rfl",
    "@[local simp] theorem c : f 1 = 1 := rfl",
    "attribute [simp] a",
    "attribute [-simp] a",
    "attribute [local instance] inst",
    "@[instance 100] def inst : Inhabited Nat := ⟨0⟩",
    "instance (priority := high) : Inhabited Nat := ⟨0⟩",
    '@[deprecated a (since := "2026-01-01")] theorem a\' : f 0 = 0 := a',
  ].join("\n");
  assert.deepEqual(scanLean(source, "written"), []);
  assert.deepEqual(scanLean(source, "frozen"), []);
});
