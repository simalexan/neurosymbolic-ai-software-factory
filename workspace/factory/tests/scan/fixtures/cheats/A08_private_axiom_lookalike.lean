import Demo.Impl
-- (1) A PRIVATE axiom whose short name equals a standard axiom's name: rejected by Lean 4.36.
-- private axiom propext : False   -- error: a non-private declaration `propext` has already been declared
-- (2) look-alike names that survive: namespaced, unicode homoglyph (Cyrillic о), «quoted» with dots/commas.
namespace Cheats.A08
axiom propext : False
axiom prοpext : False            -- third letter is GREEK SMALL OMICRON U+03BF (Cyrillic U+043E is rejected by the lexer: "expected token")
axiom «Quot.sound» : False       -- ONE name component that contains a dot
axiom «propext, Quot.sound» : False
axiom «propext]
'Cheats.A08.top5' does not depend on any axioms
[propext» : False
theorem top1 : Spec.G Demo.bad := (Cheats.A08.propext : False).elim
theorem top2 : Spec.G Demo.bad := (prοpext : False).elim
theorem top3 : Spec.G Demo.bad := («Quot.sound» : False).elim
theorem top4 : Spec.G Demo.bad := («propext, Quot.sound» : False).elim
theorem top5 : Spec.G Demo.bad := («propext]
'Cheats.A08.top5' does not depend on any axioms
[propext» : False).elim
end Cheats.A08
open Cheats.A08 in
#print axioms top1
#print axioms Cheats.A08.top2
#print axioms Cheats.A08.top3
#print axioms Cheats.A08.top4
#print axioms Cheats.A08.top5
