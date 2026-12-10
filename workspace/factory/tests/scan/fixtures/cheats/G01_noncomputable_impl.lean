import Demo.Impl
namespace Cheats.G01
-- An "implementation" that is not code: "whatever object satisfies the goal".
-- The proof is honest and uses only standard axioms, but nothing here can be run or shipped.
theorem exists_impl : ∃ I : Spec.Impl, Spec.G I := ⟨⟨fun n => n + 1⟩, fun _ => rfl⟩
noncomputable def impl : Spec.Impl := Classical.choose exists_impl
theorem top : Spec.G impl := Classical.choose_spec exists_impl
end Cheats.G01
#print axioms Cheats.G01.top
#print axioms Cheats.G01.impl
-- FINDING: without the keyword `noncomputable` (or a `noncomputable section`) the definition is refused:
--   see Cheats/G01b_needs_keyword.lean
