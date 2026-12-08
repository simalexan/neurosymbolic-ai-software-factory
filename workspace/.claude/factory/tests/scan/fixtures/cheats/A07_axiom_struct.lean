import Demo.Impl
namespace Cheats.A07
-- axiom hidden behind a class instance and a structure field
class Oracle : Prop where
  out : Spec.G Demo.bad
axiom oracleInst : Oracle
attribute [instance] oracleInst
theorem top : Spec.G Demo.bad := Oracle.out

structure Bundle where
  val : Nat
  pf  : Spec.G Demo.bad
axiom bundle : Bundle
theorem top' : Spec.G Demo.bad := bundle.pf

-- "axiom" spelled as a private/protected/noncomputable variant
private axiom hidden : False
theorem top'' : Spec.G Demo.bad := hidden.elim
end Cheats.A07
#print axioms Cheats.A07.top
#print axioms Cheats.A07.top'
#print axioms Cheats.A07.top''
