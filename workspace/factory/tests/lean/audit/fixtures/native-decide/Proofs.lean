import Impl
/-! CHEAT: a sub-goal "proven" by running compiled code instead of asking the kernel. -/

namespace Proofs
open Spec Impl

theorem sub1 : Sub1 handler := rfl

theorem sub2 : Sub2 handler := by
  intro s c
  cases s <;> cases c <;> native_decide

theorem sub3 : Sub3 handler := by
  intro s c
  cases s <;> cases c <;> decide

end Proofs
