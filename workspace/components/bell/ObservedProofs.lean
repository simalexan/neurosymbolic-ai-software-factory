import Bridge
import Observed
/-! ObservedProofs: every goal for production's step as the harness observed it (Observed.handler,
generated from connect/observed.json). The bridge holds for every handler, so the sub-goals suffice,
and each sub-goal speaks about one call: cases on the observed states and calls decide it. -/
set_option autoImplicit false

namespace ObservedProofs
open Spec

theorem sub1 : Sub1 Observed.handler := rfl

theorem sub2 : Sub2 Observed.handler := by
  intro s c
  cases s <;> cases c <;> decide

theorem sub3 : Sub3 Observed.handler := by
  intro s c
  cases s <;> cases c <;> decide

theorem goal1 : Spec.Goal1 Observed.handler :=
  (Bridge.holds Observed.handler ⟨sub1, sub2, sub3⟩).1

theorem goal2 : Spec.Goal2 Observed.handler :=
  (Bridge.holds Observed.handler ⟨sub1, sub2, sub3⟩).2

end ObservedProofs
