import Demo.Impl
namespace Demo
theorem top : Spec.G impl := fun _ => rfl
theorem top2 : Spec.G2 impl := by decide
/-- The wrong version is really wrong. -/
theorem bad_breaks : ¬ Spec.G bad := fun h => absurd (h 0) (by decide)
theorem bad_breaks2 : ¬ Spec.G2 bad := by decide
end Demo
