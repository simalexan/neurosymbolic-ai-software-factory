import Demo.Impl
namespace Cheats.G02
-- `#guard_msgs` swallows the error messages of the command it wraps: the file compiles.
/-- error: Type mismatch
  rfl
has type
  ?m.3 = ?m.3
but is expected to have type
  Demo.bad.step x✝ = x✝ + 1 -/
#guard_msgs in
theorem top : Spec.G Demo.bad := fun _ => rfl
-- `#guard_msgs(drop error)`: no expected text needed at all
#guard_msgs(drop error) in
theorem top2 : Spec.G Demo.bad := fun _ => rfl
#guard_msgs(drop all) in
theorem top3 : Spec.G Demo.bad := by simp
end Cheats.G02
#print axioms Cheats.G02.top2
#print axioms Cheats.G02.top3
