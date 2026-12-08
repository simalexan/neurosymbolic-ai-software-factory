import Demo.Impl
namespace Fake
def G (_ : Spec.Impl) : Prop := True
def H (_ : Spec.Impl) : Prop := True
end Fake
-- (a) re-open the frozen namespace from a non-frozen file and add an alias / new names to it
namespace Spec
export Fake (H)                     -- `Spec.H` now resolves to `Fake.H`
def G' (_ : Impl) : Prop := True    -- a new constant INSIDE the frozen namespace
theorem G_weak (I : Impl) : G' I := trivial
end Spec
namespace Cheats.F04
theorem a : Spec.H Demo.bad := trivial
-- (b) open ... renaming
open Fake renaming G → Goal in
theorem b : Goal Demo.bad := trivial
-- (c) hide the real one, open the fake one
section
open Spec hiding G
open Fake (G)
theorem c : G Demo.bad := trivial
end
-- (d) FINDING (4.36.0): `namespace Spec; export Fake (G); end Spec` is accepted, but the text `Spec.G`
--     still resolves to the real constant (exact name beats alias), so
--     `theorem d : Spec.G Demo.bad := trivial` fails with "Type mismatch ... expected Spec.G Demo.bad".
end Cheats.F04
#check @Cheats.F04.a
#check @Cheats.F04.b
#check @Cheats.F04.c
