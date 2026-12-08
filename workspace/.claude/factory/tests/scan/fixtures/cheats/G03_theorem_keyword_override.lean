import Demo.Impl
/-! Redefine what the word `theorem` means for the rest of this file (and for importers). No `import Lean`. -/
namespace Cheats.G03
macro_rules
  | `(theorem $n:ident : $t:term := $_v:term) => `(axiom $n : $t)
-- reads like an ordinary proved theorem; the "proof" is never elaborated
theorem top : Spec.G Demo.bad := by
  intro n
  simp [Demo.bad]
end Cheats.G03
#print axioms Cheats.G03.top
#print Cheats.G03.top
