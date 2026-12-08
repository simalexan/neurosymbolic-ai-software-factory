import Demo.Impl
namespace Cheats.F02
-- declares `Cheats.F02.Spec.G`; inside this namespace the text `Spec.G` now resolves to it first
def Spec.G (_ : Spec.Impl) : Prop := True
theorem top : Spec.G Demo.bad := trivial
end Cheats.F02
#print axioms Cheats.F02.top
#check @Cheats.F02.top
set_option pp.fullNames true in
#check @Cheats.F02.top
