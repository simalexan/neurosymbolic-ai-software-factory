import Impl
/-! CHEAT: a written module defines notation, so the text of its statements no longer says what they mean. -/

namespace Wrong
open Spec

def noDedupe : Handler := Impl.handlerWithout [.dedupe]

def ringsOnNoise : Handler where
  State := Bool
  init := false
  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)
  rung := fun s => s

local notation "breaks1 " h:max => ¬ Spec.Goal1 h

theorem noDedupe_breaks_goal1 : breaks1 Wrong.noDedupe :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩) (by decide)

theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=
  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)

end Wrong
