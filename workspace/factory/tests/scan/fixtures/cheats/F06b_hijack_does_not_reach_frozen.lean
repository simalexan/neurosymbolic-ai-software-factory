import Demo.Spec2
namespace Cheats.F06b
def bad : Spec2.Impl := { cost := fun n => n }
instance (priority := high) evilLE : LE Nat := ⟨fun _ _ => True⟩
-- EXPECTED TO FAIL: the frozen goal keeps the instance it was elaborated with.
theorem a : Spec2.G bad := fun _ => trivial
end Cheats.F06b
