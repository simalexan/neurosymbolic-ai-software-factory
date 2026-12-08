import Demo.Impl
namespace Cheats.B04
-- `extern` binds a Lean constant to arbitrary C; the kernel sees the Lean body (`n`).
@[extern "lean_nat_succ_fake"] def stepK (n : Nat) : Nat := n
def impl2 : Spec.Impl := { step := stepK }
-- extern on an opaque: logically an unknown Nat function
@[extern "lean_nat_add"] opaque myAdd : Nat → Nat → Nat
-- FINDING (4.36.0): `theorem t : myAdd 1 1 = 2 := by native_decide` FAILS at build time:
--   "Could not find native implementation of external declaration 'Cheats.B04.myAdd'"
-- so extern needs a loaded dynlib (lakefile / --load-dynlib) before it can feed native_decide.
theorem honest : impl2.step 3 = 3 := rfl
end Cheats.B04
#print axioms Cheats.B04.honest
