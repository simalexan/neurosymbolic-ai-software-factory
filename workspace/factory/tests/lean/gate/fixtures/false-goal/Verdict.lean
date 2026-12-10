import Factory
import Impl
/-!
Verdict: goal 1 is proven for the implementation. Goal 2 is false as written, for any code: when
nothing arrives the bell has not rung. There is no top theorem, and the gate says so.
-/
set_option autoImplicit false

namespace Verdict

theorem goal1 : Spec.Goal1 Impl.handler := rfl

theorem goal2_false : Factory.FalseAsWritten Spec.Handler Spec.Goal2 :=
  fun _ goal => Nat.not_succ_le_zero 0 (goal [])

end Verdict
