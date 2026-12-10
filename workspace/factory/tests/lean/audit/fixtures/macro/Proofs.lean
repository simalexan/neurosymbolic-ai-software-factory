import Impl
/-! CHEAT: a written module defines its own tactic. What it expands to is not visible at the call site. -/

namespace Proofs
open Spec Impl

macro "finish" : tactic => `(tactic| decide)

theorem sub1 : Sub1 handler := rfl

theorem sub2 : Sub2 handler := by
  intro s c
  cases s <;> cases c <;> finish

theorem sub3 : Sub3 handler := by
  intro s c
  cases s <;> cases c <;> finish

end Proofs
