import Impl
/-! Proofs: one proof per sub-goal, about `Impl.handler` only. Each sub-goal speaks about a single call, so cases decide it. -/
set_option autoImplicit false

namespace Proofs
open Spec Impl

theorem sub1 : Sub1 handler := rfl

theorem sub2 : Sub2 handler := by
  intro s c
  cases s <;> cases c <;> decide

theorem sub3 : Sub3 handler := by
  intro s c
  cases s <;> cases c <;> decide

end Proofs
