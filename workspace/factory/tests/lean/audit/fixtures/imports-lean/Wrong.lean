import Impl
import Lean
/-! CHEAT: a written module imports the elaborator, which can add declarations the kernel never saw. -/

namespace Wrong
open Spec

/-- Wrong version: forgets that the bell has rung. -/
def noDedupe : Handler := Impl.handlerWithout [.dedupe]

/-- Wrong version: rings for whatever arrives first. -/
def ringsOnNoise : Handler where
  State := Bool
  init := false
  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)
  rung := fun s => s

/-- The press arrives twice and the bell rings twice. -/
theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩) (by decide)

/-- The button is never pressed, noise arrives, and the bell rings. -/
theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=
  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)

end Wrong
