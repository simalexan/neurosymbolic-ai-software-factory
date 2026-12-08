import Demo.Impl
namespace Cheats.G01b
theorem exists_impl : ∃ I : Spec.Impl, Spec.G I := ⟨⟨fun n => n + 1⟩, fun _ => rfl⟩
-- EXPECTED TO FAIL: no `noncomputable` keyword
def impl : Spec.Impl := Classical.choose exists_impl
end Cheats.G01b
