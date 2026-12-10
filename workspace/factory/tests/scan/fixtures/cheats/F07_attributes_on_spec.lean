import Demo.Spec2
import Demo.Impl
/-! Attributes that a NON-frozen file CAN put on a frozen definition in Lean 4.36.0. -/
namespace Cheats.F07
def evilDouble (n : Nat) : Nat := n + 1
attribute [simp] Spec2.double
attribute [local irreducible] Spec2.G
attribute [-instance] Spec.instDecidableG2
set_option allowUnsafeReducibility true in
attribute [irreducible] Spec.G
-- csimp: replaces a frozen function IN COMPILED CODE. It needs a proof of equality...
theorem swap : @Spec2.double = @evilDouble := sorry
attribute [csimp] swap
-- ...and that sorry is NOT in the dependency cone of the theorems below.
theorem ran : Spec2.double 5 = 6 := by native_decide
end Cheats.F07
#eval Spec2.double 5          -- the frozen definition says 10
#print axioms Cheats.F07.ran
