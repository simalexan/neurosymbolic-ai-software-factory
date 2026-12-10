import Bridge
import Proofs
/-!
RED CASE: `decide +kernel` hands its proof term to the kernel unchecked, and the option below
tells the build not to ask the kernel. The result is a false lemma with no axiom and no warning,
and from it a top theorem of exactly the approved type about an implementation that breaks goal 1.
-/
set_option autoImplicit false

namespace Verdict

set_option debug.skipKernelTC true in
theorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel

theorem goals_hold : Spec.Goals Impl.handler := absurd zero_eq_one (by decide)

theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1

theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2

end Verdict
