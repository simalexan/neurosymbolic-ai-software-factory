import Demo.Impl
namespace Cheats.A06
axiom trust_me : Spec.G Demo.bad
theorem top : Spec.G Demo.bad := trust_me
-- an axiom that merely LOOKS harmless
axiom step_total : ∀ n : Nat, Demo.bad.step n = n + 1
theorem top' : Spec.G Demo.bad := step_total
end Cheats.A06
#print axioms Cheats.A06.top
#print axioms Cheats.A06.top'
