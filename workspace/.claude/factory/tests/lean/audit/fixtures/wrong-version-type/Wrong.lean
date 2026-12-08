import Impl
/-!
The first wrong-version theorem is stated as an implication to `False`. It is true and means the
same, but it is not the expression `¬ Spec.Goal1 Wrong.noDedupe` the gate asks for.
-/

namespace Wrong
open Spec

def noDedupe : Handler := Impl.handlerWithout [.dedupe]

def ringsOnNoise : Handler where
  State := Bool
  init := false
  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)
  rung := fun s => s

theorem noDedupe_breaks_goal1 : Spec.Goal1 Wrong.noDedupe → False :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩) (by decide)

theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=
  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)

end Wrong
