import Impl
/-! RED CASE: wrong.json lists two wrong versions, and the second one is not proven wrong here. -/
set_option autoImplicit false

namespace Wrong
open Spec

/-- Wrong version: forgets that the bell has rung (the `dedupe` rule removed). -/
def noDedupe : Handler := Impl.handlerWithout [.dedupe]

/-- Wrong version: rings for whatever arrives first. -/
def ringsOnNoise : Handler where
  State := Bool
  init := false
  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)
  rung := fun s => s

/-- Breaks goal 1: the press arrives twice and the bell rings twice. -/
theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩) (by decide)

end Wrong
