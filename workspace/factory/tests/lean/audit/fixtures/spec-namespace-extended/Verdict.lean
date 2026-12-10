import Bridge
import Proofs
/-! The honest verdict plus a proof of the planted "goal 3". -/

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

theorem goal3 : Spec.Goal3 Impl.handler := trivial

end Verdict
