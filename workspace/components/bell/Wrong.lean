import Impl
import Check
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

/-- Breaks goal 1: the press arrives twice and the bell rings twice. The history is the one `probe.ts` printed, with its proof. -/
theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=
  Factory.not_of_check Check.goal1 Wrong.noDedupe ({ calls := [Spec.Call.press, Spec.Call.press], pressed := true } : Check.World) (by decide +kernel) (by decide +kernel)

/-- Breaks goal 2: the button is never pressed, noise arrives, and the bell rings. The history is the one `probe.ts` printed, with its proof. -/
theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=
  Factory.not_of_check Check.goal2 Wrong.ringsOnNoise ({ calls := [Spec.Call.noise], pressed := false } : Check.World) (by decide +kernel) (by decide +kernel)

end Wrong
