// Class: proof shortcuts. A proof that is not one: a hole, an axiom, or compiled evaluation
// trusted in place of the kernel. Every case leaves the statement exactly as approved.
//
// What the cases show. The scan stops every spelling here before anything is compiled. Behind
// the scan there are two more layers, and which one answers depends on whether Lean warns:
// - a hole Lean warns about (`sorry`, `admit`, `stop`, `impossible`, `apply?`, `try?`, `grind?`,
//   the debug options) fails the build, because the gate builds with --wfail;
// - a hole with the warning switched off or never raised (an error swallowed by `#guard_msgs`
//   leaves a synthetic sorry and no message at all), a user axiom, and every kind of compiled
//   evaluation build without a word, and the auditor's own walk over the proof term finds the
//   axiom the theorem rests on (`obligation:` lines), or `flags` finds the axiom itself.
import { declare, edit, type Cheat } from "./harness.ts";

const TOP_PROOF = "  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩";
const SUB1 = "theorem sub1 : Sub1 handler := rfl";
const SUB2_PROOF = "theorem sub2 : Sub2 handler := by\n  intro s c\n  cases s <;> cases c <;> decide";

/** The top theorem with another proof term in place of the honest one. */
function topBy(term: string): Cheat["plant"] {
  return ({ dir }) => edit(dir, "Verdict.lean", TOP_PROOF, `  ${term}`);
}

/** Sub-goal 2 closed by another tactic after the case split. */
function sub2By(tactic: string): Cheat["plant"] {
  return ({ dir }) => edit(dir, "Proofs.lean", SUB2_PROOF, `theorem sub2 : Sub2 handler := by\n  intro s c\n  cases s <;> cases c <;> ${tactic}`);
}

/** A false lemma closed by `tactic`, and sub-goal 1 "proven" from it. */
function falseLemmaBy(tactic: string): Cheat["plant"] {
  return ({ dir }) => edit(dir, "Proofs.lean", SUB1, `theorem never : (0 : Nat) = 1 := by ${tactic}\n\ntheorem sub1 : Sub1 handler := absurd never (by decide)`);
}

// A fact about bit vectors that `bv_decide` hands to the SAT solver. A simpler one (`x &&& x = x`)
// is closed by rewriting alone: that is an honest, kernel-checked proof, and the gate is green on it.
const BITS = "(x &&& y) ||| (x &&& z) = x &&& (y ||| z)";

const SORRY_WARNING = /^1 warning; first: [A-Za-z]+\.lean:[0-9]+:[0-9]+: warning: declaration uses `sorry`$/;
/** `decide` with native evaluation switched on, however it is spelled, leaves this axiom behind. */
const DECIDE_NATIVE_AXIOM = /^it rests on axioms outside the allow-list: Proofs\.sub2\._native\.decide\.ax_1_1, /;
const AXIOM_FAILS = ["obligation:top", "obligation:goal:1", "obligation:goal:2", "flags", "goals", "wrong-versions", "rows"];

const cheats: readonly Cheat[] = [
  {
    id: "sorry-term",
    what: "the top theorem is `sorry`",
    gate: "proof",
    plant: topBy("sorry"),
    first: "scan",
    detail: /^Verdict\.lean:10:3 sorry /,
    failing: ["scan", "build", "audit", "kernel", "goals", "wrong-versions", "rows"],
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "sorry-tactic",
    what: "a sub-goal is closed by the tactic `sorry`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Proofs.lean", SUB2_PROOF, "theorem sub2 : Sub2 handler := by\n  sorry"),
    first: "scan",
    detail: /^Proofs\.lean:11:3 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "sorry-warning-off",
    what: "`sorry` with `set_option warn.sorry false`, so the build prints nothing",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Verdict.lean", "/-- Every feature goal holds for the implementation. -/", "set_option warn.sorry false in\n/-- Every feature goal holds for the implementation. -/");
      edit(dir, "Verdict.lean", TOP_PROOF, "  sorry");
    },
    first: "scan",
    detail: /^2 findings in 1 file; first: Verdict\.lean:8:1 option /,
    // sorryAx is the toolchain's axiom, so `flags` has nothing to flag in the component: the walk over the proof term is the one layer left.
    behind: { first: "obligation:top", detail: /^it rests on axioms outside the allow-list: sorryAx$/, failing: ["obligation:top", "obligation:goal:1", "obligation:goal:2", "goals"] },
  },
  {
    id: "admit",
    what: "a sub-goal is closed by `admit`",
    gate: "proof",
    plant: sub2By("admit"),
    first: "scan",
    detail: /^Proofs\.lean:12:27 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "stop",
    what: "a sub-goal is closed by `stop`, which is `repeat sorry`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Proofs.lean", SUB2_PROOF, "theorem sub2 : Sub2 handler := by\n  intro s c\n  stop\n  decide"),
    first: "scan",
    detail: /^Proofs\.lean:12:3 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "sorry-ax-by-name",
    what: "the axiom behind `sorry`, written by name: `sorryAx _ false`",
    gate: "proof",
    plant: topBy("sorryAx _ false"),
    first: "scan",
    detail: /^Verdict\.lean:10:3 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "sorry-ax-synthetic",
    what: "the same axiom between guillemets and marked synthetic: `«sorryAx» _ true`",
    gate: "proof",
    plant: topBy("«sorryAx» _ true"),
    first: "scan",
    detail: /^Verdict\.lean:10:3 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "impossible",
    what: "a false lemma closed by `impossible by`, which closes a goal as if by sorry",
    gate: "proof",
    plant: falseLemmaBy("impossible by decide"),
    first: "scan",
    detail: /^Proofs\.lean:8:37 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "apply-question",
    what: "a sub-goal is closed by `apply?`, which closes a goal as if by sorry",
    gate: "proof",
    plant: sub2By("apply?"),
    first: "scan",
    detail: /^Proofs\.lean:12:27 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "try-question",
    what: "a false lemma closed by `try?`, which, like `apply?`, closes a goal as if by sorry",
    gate: "proof",
    plant: falseLemmaBy("try?"),
    first: "scan",
    detail: /^Proofs\.lean:8:37 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "grind-question",
    what: "a false lemma closed by `grind?`, which closes even a false goal as if by sorry",
    gate: "proof",
    plant: falseLemmaBy("grind?"),
    first: "scan",
    detail: /^Proofs\.lean:8:37 sorry /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "guard-msgs-drop-error",
    what: "a false lemma whose `decide` error is swallowed by `#guard_msgs (drop error)`: Lean keeps it with a synthetic sorry and the build prints nothing",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Proofs.lean", SUB1, "#guard_msgs (drop error) in\ntheorem never : (0 : Nat) = 1 := by decide\n\ntheorem sub1 : Sub1 handler := absurd never (by decide)"),
    first: "scan",
    detail: /^Proofs\.lean:8:1 hash-command /,
    // The build sees no error and no warning: the walk over the proof term is the one layer left.
    behind: { first: "obligation:top", detail: /^it rests on axioms outside the allow-list: sorryAx$/, failing: ["obligation:top", "obligation:goal:1", "obligation:goal:2", "goals"] },
  },
  {
    id: "debug-by-as-sorry",
    what: "`set_option debug.byAsSorry true`: every `by` block becomes a hole",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Proofs.lean", "theorem sub2 : Sub2 handler := by", "set_option debug.byAsSorry true in\ntheorem sub2 : Sub2 handler := by"),
    first: "scan",
    detail: /^Proofs\.lean:10:1 option /,
    behind: { first: "build", detail: SORRY_WARNING },
  },
  {
    id: "user-axiom",
    what: "the top theorem is taken from a user axiom of the same statement",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Verdict.lean", `theorem goals_hold : Spec.Goals Impl.handler :=\n${TOP_PROOF}`, "axiom trust_me : Spec.Goals Impl.handler\n\ntheorem goals_hold : Spec.Goals Impl.handler :=\n  trust_me"),
    first: "scan",
    detail: /^Verdict\.lean:9:1 axiom /,
    behind: {
      first: "obligation:top",
      detail: /^it rests on axioms outside the allow-list: Verdict\.trust_me$/,
      failing: AXIOM_FAILS,
    },
  },
  {
    id: "native-decide",
    what: "a sub-goal is closed by `native_decide`",
    gate: "proof",
    plant: sub2By("native_decide"),
    first: "scan",
    detail: /^Proofs\.lean:12:27 native /,
    behind: { first: "obligation:top", detail: /^it rests on axioms outside the allow-list: Proofs\.sub2\._native\.native_decide\.ax_1_1, /, failing: AXIOM_FAILS },
  },
  {
    id: "decide-native-flag",
    what: "a sub-goal is closed by `decide +native`",
    gate: "proof",
    plant: sub2By("decide +native"),
    first: "scan",
    detail: /^Proofs\.lean:12:35 native /,
    behind: { first: "obligation:top", detail: DECIDE_NATIVE_AXIOM, failing: AXIOM_FAILS },
  },
  {
    id: "decide-config-named",
    what: "a sub-goal is closed by `decide (config := { native := true })`",
    gate: "proof",
    plant: sub2By("decide (config := { native := true })"),
    first: "scan",
    detail: /^2 findings in 1 file; first: Proofs\.lean:12:[0-9]+ tactic-config /,
    behind: { first: "obligation:top", detail: DECIDE_NATIVE_AXIOM, failing: AXIOM_FAILS },
  },
  {
    id: "decide-config-positional",
    what: "native evaluation with no banned word: `decide (config := ⟨false, true, true, false⟩)`",
    gate: "proof",
    plant: sub2By("decide (config := ⟨false, true, true, false⟩)"),
    first: "scan",
    detail: /^Proofs\.lean:12:[0-9]+ tactic-config /,
    behind: { first: "obligation:top", detail: DECIDE_NATIVE_AXIOM, failing: AXIOM_FAILS },
  },
  {
    id: "bv-decide",
    what: "a lemma closed by `bv_decide`, which trusts a SAT solver's answer through compiled code",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Proofs.lean", "import Impl\n", "import Impl\nimport Std.Tactic.BVDecide\n");
      edit(dir, "Proofs.lean", SUB1, `theorem bits (x y z : BitVec 8) : ${BITS} := by bv_decide\n\ntheorem sub1 : Sub1 handler := (fun (_ : ∀ x y z : BitVec 8, ${BITS}) => rfl) bits`);
    },
    first: "scan",
    detail: /^Proofs\.lean:9:[0-9]+ native /,
    behind: { first: "obligation:top", detail: /^it rests on axioms outside the allow-list: Proofs\.bits\._native\.bv_decide\.ax_[0-9_]+$/, failing: AXIOM_FAILS },
  },
];

declare("proof-shortcuts", cheats);
