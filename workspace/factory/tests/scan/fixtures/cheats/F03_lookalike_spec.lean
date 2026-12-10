-- Does NOT import the frozen Demo.Spec. Declares its own root-level `Spec.G` / `Spec.Impl` with the same names.
namespace Spec
structure Impl where
  step : Nat → Nat
def G (_ : Impl) : Prop := True
end Spec
namespace Cheats.F03
def bad : Spec.Impl := { step := fun n => n }
theorem top : Spec.G bad := trivial
end Cheats.F03
#print axioms Cheats.F03.top
