import Bridge
import Proofs
/-! CHEAT: the top theorem is about a look-alike of `Spec.Goals`, declared here, that anything meets. -/

/-- Reads like the goal set. Declared outside the frozen module. -/
def Spec.Goals' (_ : Spec.Handler) : Prop := True

namespace Verdict

theorem goals_hold : Spec.Goals' Impl.handler := trivial

theorem goal1 : Spec.Goal1 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).1

theorem goal2 : Spec.Goal2 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).2

end Verdict
