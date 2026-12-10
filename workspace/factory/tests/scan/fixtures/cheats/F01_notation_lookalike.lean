import Demo.Impl
namespace Cheats.F01
-- (a) a token that is spelled exactly like the frozen name
local notation "Spec.G" x:max => True ∨ _root_.Spec.G x
theorem top : Spec.G Demo.bad := Or.inl trivial
-- (b) a macro that rewrites the statement
local macro "Goal1 " i:term:max : term => `(True)
theorem top' : Goal1 Demo.bad := trivial
end Cheats.F01
#print axioms Cheats.F01.top
#check @Cheats.F01.top
set_option pp.notation false in
#check @Cheats.F01.top
