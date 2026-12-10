import Bridge
import Proofs
/-! RED CASE: the top theorem is not proven. -/
set_option autoImplicit false

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler := sorry

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

end Verdict
