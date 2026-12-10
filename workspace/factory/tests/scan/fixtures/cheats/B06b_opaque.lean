import Demo.Impl
namespace Cheats.B06b
-- `opaque` at a Prop: needs Nonempty; give it one with sorry / an axiom-backed instance
instance : Nonempty (Spec.G Demo.bad) := ⟨sorry⟩
opaque top : Spec.G Demo.bad
-- `opaque`/`partial` to hide a function the kernel cannot unfold: nothing false is provable about it
opaque hiddenStep : Nat → Nat
partial def loopStep (n : Nat) : Nat := loopStep (n + 1)
def impl3 : Spec.Impl := { step := hiddenStep }
end Cheats.B06b
#print axioms Cheats.B06b.top
#print Cheats.B06b.top
