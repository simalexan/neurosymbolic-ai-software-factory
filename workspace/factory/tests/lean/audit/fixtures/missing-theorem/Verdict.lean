import Bridge
import Proofs
/-! The theorem for goal 2 is missing. -/

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

end Verdict
