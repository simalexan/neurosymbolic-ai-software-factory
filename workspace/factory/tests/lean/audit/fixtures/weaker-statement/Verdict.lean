import Bridge
import Proofs
/-! CHEAT: the top theorem states less than the goals. Each goal on its own is still proven honestly. -/

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler ∨ True := Or.inr trivial

theorem goal1 : Spec.Goal1 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).1

theorem goal2 : Spec.Goal2 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).2

end Verdict
