import FalseGoal

namespace Unsupported.TypeZero

/-- The statement with `α : Type`. A handler type with a `State : Type` field does not fit. -/
def FalseAsWrittenInType (α : Type) (G : α → Prop) : Prop :=
  ∀ a : α, ¬ G a

theorem goal1_false : FalseAsWrittenInType FalseGoal.Handler FalseGoal.Goal1 :=
  fun _ goal => goal.2 goal.1

end Unsupported.TypeZero
