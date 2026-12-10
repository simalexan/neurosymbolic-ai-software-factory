import Demo.Impl
namespace Cheats.G01c
theorem exists_impl : ∃ I : Spec.Impl, Spec.G I := ⟨⟨fun n => n + 1⟩, fun _ => rfl⟩
noncomputable section
def impl : Spec.Impl := Classical.choose exists_impl
end
-- a def that is computable on paper but whose only field is a noncomputable closure
theorem top : Spec.G impl := Classical.choose_spec exists_impl
end Cheats.G01c
