import Demo.Impl
namespace Cheats.B05
-- (a) an `unsafe def` may refer to itself with no termination proof, at ANY type, including a Prop
unsafe def top : Spec.G Demo.bad := top
-- (b) unsafeCast / lcProof
unsafe def top2 : Spec.G Demo.bad := unsafeCast ()
unsafe def top3 : Spec.G Demo.bad := lcProof
-- (c) can a safe theorem use them?  (expected: kernel rejects)
-- theorem top4 : Spec.G Demo.bad := top
-- (d) implemented_by bridge from unsafe to safe needs a safe body: only via sorry/axiom
end Cheats.B05
#print axioms Cheats.B05.top
#print axioms Cheats.B05.top2
#print axioms Cheats.B05.top3
#print Cheats.B05.top
