/-
FROZEN-STYLE SPEC MODULE (scratch experiment).
An implementation is a value of `Spec.Impl`; a goal is a `Spec.Impl → Prop`.
-/
namespace Spec

/-- What every implementation must provide. -/
structure Impl where
  step : Nat → Nat

/-- Goal 1: on every input the step returns the successor. -/
def G (I : Impl) : Prop := ∀ n : Nat, I.step n = n + 1

/-- Goal 2 (bounded, decidable): on inputs below 8 the step is strictly increasing. -/
def G2 (I : Impl) : Prop := ∀ n : Fin 8, n.val < I.step n.val

instance (I : Impl) : Decidable (G2 I) := by unfold G2; infer_instance

end Spec
