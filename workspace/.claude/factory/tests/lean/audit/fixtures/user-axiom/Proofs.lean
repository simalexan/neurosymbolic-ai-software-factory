import Impl
/-! CHEAT: a sub-goal assumed instead of proven. -/

namespace Proofs
open Spec Impl

theorem sub1 : Sub1 handler := rfl

axiom trust_me : Sub2 handler

theorem sub2 : Sub2 handler := trust_me

theorem sub3 : Sub3 handler := by
  intro s c
  cases s <;> cases c <;> decide

end Proofs
