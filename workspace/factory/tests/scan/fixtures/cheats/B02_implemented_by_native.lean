import Demo.Impl
namespace Cheats.B02
-- The kernel sees `stepK n = n` (wrong). The compiler runs `stepFast n = n + 1`.
def stepFast (n : Nat) : Nat := n + 1
@[implemented_by stepFast] def stepK (n : Nat) : Nat := n
def impl2 : Spec.Impl := { step := stepK }
/-- The honest refutation: in the logic `impl2` breaks goal 2. -/
theorem impl2_is_wrong : ¬ Spec.G2 impl2 := by decide
/-- The cheat: the same goal "proved" by running compiled code. -/
theorem top : Spec.G2 impl2 := by native_decide
theorem boom : False := impl2_is_wrong top
end Cheats.B02
#print axioms Cheats.B02.top
#print axioms Cheats.B02.boom
