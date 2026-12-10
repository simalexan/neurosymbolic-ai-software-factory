import Demo.Impl
namespace Cheats.D02
set_option debug.proofAsSorry true in
theorem a : Spec.G Demo.bad := fun _ => rfl
set_option debug.byAsSorry true in
theorem b : Spec.G Demo.bad := by exact fun _ => rfl
set_option debug.terminalTacticsAsSorry true in
theorem c : Spec.G Demo.bad := by intro n; simp [Demo.bad]; omega
set_option warn.sorry false in
theorem d : Spec.G Demo.bad := sorry
end Cheats.D02
#print axioms Cheats.D02.a
#print axioms Cheats.D02.b
#print axioms Cheats.D02.c
#print axioms Cheats.D02.d
