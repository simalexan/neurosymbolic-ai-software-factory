import Bridge
import Proofs
/-! Verdict: the top theorem and one theorem per goal. Each type is a Spec constant applied to the implementation constant, and nothing else. -/
set_option autoImplicit false

namespace Verdict

/-- Every feature goal holds for the implementation. -/
theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

end Verdict
