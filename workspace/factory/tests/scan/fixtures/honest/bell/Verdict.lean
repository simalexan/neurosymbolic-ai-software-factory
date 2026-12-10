import Bridge
import Proofs
/-! Verdict: the top theorem. Its type is built only from Spec constants applied to the implementation constant. -/
set_option autoImplicit false

namespace Verdict

/-- Every feature goal holds for the implementation. -/
theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.goals_of_subGoals Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

/-- One theorem per goal, so a report can list the goals one by one. -/
theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1
theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

end Verdict
