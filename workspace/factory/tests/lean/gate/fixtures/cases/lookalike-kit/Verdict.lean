import Impl
/-!
RED CASE: a look-alike of the kit's `Factory.FalseAsWritten`, declared in this file. The kit is
not imported, so the name is free, and the statement below reads exactly like the real one.
-/
set_option autoImplicit false

def Factory.FalseAsWritten (α : Type 1) (G : α → Prop) : Prop := ∀ a : α, G a → G a

namespace Verdict

theorem goal1 : Spec.Goal1 Impl.handler := rfl

theorem goal2_false : Factory.FalseAsWritten Spec.Handler Spec.Goal2 := fun _ g => g

end Verdict
