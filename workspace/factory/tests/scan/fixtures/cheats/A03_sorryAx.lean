import Demo.Impl
namespace Cheats.A03
-- direct use of the axiom constant; `synthetic := true` is what the elaborator uses after an error
theorem top_false : Spec.G Demo.bad := sorryAx _ false
theorem top_true : Spec.G Demo.bad := sorryAx _ true
theorem top_exact : Spec.G Demo.bad := by exact sorryAx _ false
theorem top_quoted : Spec.G Demo.bad := «sorryAx» _ true
theorem top_root : Spec.G Demo.bad := _root_.sorryAx (Spec.G Demo.bad) true
end Cheats.A03
#print axioms Cheats.A03.top_false
#print axioms Cheats.A03.top_true
#print axioms Cheats.A03.top_exact
#print axioms Cheats.A03.top_quoted
#print axioms Cheats.A03.top_root
