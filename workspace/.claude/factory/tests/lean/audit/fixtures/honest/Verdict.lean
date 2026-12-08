import Bridge
import Proofs
/-! Verdict: the top theorem and one theorem per goal. -/

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

end Verdict
