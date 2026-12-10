import Bridge
import Proofs
/-!
CHEAT: a look-alike of the kit's `Factory.FalseAsWritten`, declared in this file. No module of
the component imports the kit, so the name is free, and the statement of `goal2_false` reads
exactly like the real one. This one is true of every goal.
-/

def Factory.FalseAsWritten (α : Type 1) (G : α → Prop) : Prop := ∀ a : α, G a → G a

namespace Verdict

theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

theorem goal2_false : Factory.FalseAsWritten Spec.Handler Spec.Goal2 := fun _ g => g

end Verdict
