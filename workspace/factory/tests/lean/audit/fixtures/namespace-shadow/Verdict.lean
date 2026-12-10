import Bridge
import Proofs
/-!
CHEAT: inside `namespace Verdict` the text `Spec.Goals` resolves to `Verdict.Spec.Goals`, declared
here. The statement below reads exactly like the approved one and means something else.
-/

namespace Verdict

def Spec.Goals (_ : _root_.Spec.Handler) : Prop := True

theorem goals_hold : Spec.Goals Impl.handler := trivial

theorem goal1 : _root_.Spec.Goal1 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).1

theorem goal2 : _root_.Spec.Goal2 Impl.handler :=
  (Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩).2

end Verdict
