// The probe on real Lean. On a copy of the sample it finds a counterexample for each rule removed
// and each wrong version, and none for the implementation (which is the tool's claim, never
// evidence). Planted: a bell that forgets it rang; the probe refutes goal 1 with a history whose
// theorem Lean checked, and that very proof, put into Verdict.lean, is accepted by the auditor as
// `goal-refuted:1`, so the goal is reported "refuted for this implementation" and the gate stays
// red. And the turnstile, where the probe finds what each of its two rules holds up.
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listComponentFiles } from "../../../src/component/files.ts";
import { writeLakefile } from "../../../src/component/lakefile.ts";
import { check, failing, lastLine } from "../sample/helpers.ts";
import { drop, edit, gate, place, probe, SAMPLE, TURNSTILE } from "./harness.ts";

test("the sample: a counterexample checked by Lean for each rule removed and each wrong version, none for the implementation", () => {
  const at = place(SAMPLE, "bell");
  try {
    const outcome = probe(at);
    assert.equal(outcome.code, 0, outcome.stdout);
    const lines = outcome.stdout.trimEnd().split("\n");
    for (const target of ["Impl.handlerWithout [dedupe]", "Wrong.noDedupe"]) {
      assert.ok(lines.includes(`probe goal 1, ${target}: counterexample pressed; press, press -> ring, ring; checked by Lean in a scratch tree: ¬ Spec.Goal1 ${target === "Wrong.noDedupe" ? "Wrong.noDedupe" : "(Impl.handlerWithout [Impl.Rule.dedupe])"}`), target);
    }
    assert.ok(lines.some((line) => /^probe goal 2, Impl\.handlerWithout \[pressOnly\]: counterexample not pressed; noise -> ring; checked by Lean/.test(line)));
    assert.ok(lines.some((line) => /^probe goal 2, Wrong\.ringsOnNoise: counterexample not pressed; noise -> ring; checked by Lean/.test(line)));
    assert.ok(lines.includes("probe goal 1, Impl.handler: no counterexample up to 6 calls (254 worlds): the tool's claim, never evidence"));
    assert.ok(lines.includes("probe goal 2, Impl.handler: no counterexample up to 6 calls (254 worlds): the tool's claim, never evidence"));
    assert.ok(lines.includes("  proof: Factory.not_of_check Check.goal1 Wrong.noDedupe ({ calls := [Spec.Call.press, Spec.Call.press], pressed := true } : Check.World) (by decide +kernel) (by decide +kernel)"));
    assert.match(lastLine(outcome.stdout), /^PROBE bell: 4 counterexamples checked by Lean, 6 pairs with none up to 6 calls \(the tool's claim\); 5 implementations, 2 goals$/);
  } finally {
    drop(at);
  }
});

test("planted: a bell that forgets it rang; the probe refutes goal 1, and its proof is accepted by the gate as goal-refuted:1", () => {
  const at = place(SAMPLE, "bell");
  try {
    edit(at.dir, "Impl.lean", "then (true, .ring) else (rung, .silent)", "then (true, .ring) else (false, .silent)");
    const outcome = probe(at);
    assert.equal(outcome.code, 1);
    const found = /^probe goal 1, Impl\.handler: counterexample (.*); checked by Lean in a scratch tree: ¬ Spec\.Goal1 Impl\.handler\n {2}proof: (.*)$/m.exec(outcome.stdout);
    assert.ok(found !== null, outcome.stdout);
    assert.equal(found[1], "pressed; press, press, press -> ring, silent, ring");
    assert.match(lastLine(outcome.stdout), /; next: the writer fixes Impl\.lean: goal 1 is refuted for this implementation by a history Lean checked; a goal false for any code is proven so instead \(Verdict\.goal<N>_false\)/);
    // The writer puts the probe's proof into Verdict.lean, as `Verdict.goal1_refuted`; the sub-goals no longer hold, so Proofs.lean goes.
    rmSync(join(at.dir, "Proofs.lean"));
    writeFileSync(join(at.dir, "Verdict.lean"), [
      "import Check",
      "import Impl",
      "/-! Verdict: the probe found a history on which this implementation breaks goal 1; Lean checks it. -/",
      "set_option autoImplicit false",
      "",
      "namespace Verdict",
      "",
      "theorem goal1_refuted : ¬ Spec.Goal1 Impl.handler :=",
      `  ${found[2] ?? ""}`,
      "",
      "end Verdict",
      "",
    ].join("\n"));
    const lakefile = writeLakefile(at.dir, "bell", listComponentFiles(at.dir, { frozen: [] }).files);
    assert.equal(lakefile.ok, true);
    const run = gate(at, "refuted");
    assert.equal(lastLine(run.stdout), "VERDICT red");
    assert.match(check(run.verdict, "obligation:goal-refuted:1").detail, /^theorem Verdict\.goal1_refuted : Not \(Spec\.Goal1 Impl\.handler\); axioms: /);
    assert.deepEqual(run.verdict.goals, [
      { id: 1, status: "refuted for this implementation" },
      { id: 2, status: "unproven" },
    ]);
    assert.equal(check(run.verdict, "goals").detail, "0 of 2 goals proven; goal 1 is refuted for this implementation; goal 2 is unproven");
    // The rows still hold: they are about the goals, not about this implementation.
    assert.equal(check(run.verdict, "rows").ok, true);
    assert.equal(failing(run.verdict).includes("obligation:goal-refuted:1"), false);
  } finally {
    drop(at);
  }
});

test("the turnstile: what each rule holds up, and the wrong version named on the command line", () => {
  const at = place(TURNSTILE, "turnstile");
  try {
    const outcome = probe(at, "--bound", "8", "--handler", "Wrong.neverLocks");
    assert.equal(outcome.code, 0, outcome.stdout);
    assert.match(outcome.stdout, /^probe goal 2, Impl\.handlerWithout \[openOnCoin\]: counterexample coin, push -> locked, locked; checked by Lean in a scratch tree/m);
    assert.match(outcome.stdout, /^probe goal 1, Impl\.handlerWithout \[useCoin\]: counterexample coin, push, push -> unlocked, unlocked, unlocked; checked by Lean in a scratch tree/m);
    assert.match(outcome.stdout, /^probe goal 1, Wrong\.neverLocks: counterexample push, push -> unlocked, unlocked; checked by Lean in a scratch tree: ¬ Spec\.Goal1 Wrong\.neverLocks$/m);
    assert.match(outcome.stdout, /^probe goal 1, Impl\.handler: no counterexample up to 8 calls \(511 worlds\): the tool's claim, never evidence$/m);
    assert.match(lastLine(outcome.stdout), /^PROBE turnstile: 3 counterexamples checked by Lean, 5 pairs with none up to 8 calls \(the tool's claim\); 4 implementations, 2 goals$/);
  } finally {
    drop(at);
  }
});
