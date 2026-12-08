import Impl
/-! Wrong: mistakes a developer would really make, each proven to break a goal by one concrete history. -/
set_option autoImplicit false

namespace Wrong
open Spec

/-- Wrong version: forgets that the bell has rung (the `dedupe` rule removed). -/
def noDedupe : Handler := Impl.handlerWithout [.dedupe]

/-- Wrong version: rings for whatever arrives first (written from scratch, not by removing a rule). -/
def ringsOnNoise : Handler where
  State := Bool
  init := false
  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)
  rung := fun s => s

/-- Breaks goal 1: the press arrives twice and the bell rings twice. -/
theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩) (by decide)

/-- Breaks goal 2: the button is never pressed, noise arrives, and the bell rings. -/
theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=
  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)

end Wrong
