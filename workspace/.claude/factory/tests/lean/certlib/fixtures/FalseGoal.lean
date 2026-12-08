import Factory

namespace FalseGoal

/-- An implementation type that carries its own state type, as a component's handler does. -/
structure Handler where
  State : Type
  init : State
  step : State → Bool → State

/-- A goal no handler can meet: one call both keeps the start state and changes it. -/
def Goal1 (h : Handler) : Prop :=
  h.step h.init true = h.init ∧ h.step h.init true ≠ h.init

theorem goal1_false : Factory.FalseAsWritten Handler Goal1 :=
  fun _ goal => goal.2 goal.1

end FalseGoal
