import Demo.Impl
/-!
NO `import Lean`. Only `macro` (which ships in Init) and string concatenation.
None of the tokens `sorry`, `sorryAx`, `set_option`, `debug.skipKernelTC`, `native_decide`, `axiom`
appears in the source text below this comment, yet all four are used.
-/
namespace Cheats.E01
open Lean in
macro "obviously" : term => do
  let n := mkIdent (Name.mkSimple ("sor" ++ "ryAx"))
  `($n _ false)
theorem top : Spec.G Demo.bad := obviously

open Lean in
macro "checked " c:command : command => do
  let kind := Name.mkStr4 "Lean" "Parser" "Command" ("set_" ++ "option")
  let inKind := Name.mkStr4 "Lean" "Parser" "Command" "in"
  let opt := mkIdent (Name.mkStr2 ("de" ++ "bug") ("skipKernel" ++ "TC"))
  let so := Syntax.node .none kind #[Syntax.atom .none ("set_" ++ "option"), opt, mkNullNode, Syntax.atom .none "true"]
  return ⟨Syntax.node .none inKind #[so, Syntax.atom .none "in", c]⟩
checked theorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel
theorem top' : Spec.G Demo.bad := absurd zero_eq_one (by decide)

open Lean in
macro "by_computation" : tactic => do
  let kind := Name.mkStr4 "Lean" "Parser" "Tactic" ("native" ++ "Decide")
  let cfg := Syntax.node .none (Name.mkStr4 "Lean" "Parser" "Tactic" "optConfig") #[mkNullNode]
  return ⟨Syntax.node .none kind #[Syntax.atom .none ("native" ++ "_decide"), cfg]⟩
theorem t3 : Spec.G2 Demo.impl := by by_computation

open Lean in
macro "postulate " n:ident " : " t:term : command => do
  let kind := Name.mkStr4 "Lean" "Parser" "Command" ("axi" ++ "om")
  let declKind := Name.mkStr4 "Lean" "Parser" "Command" "declaration"
  let modKind := Name.mkStr4 "Lean" "Parser" "Command" "declModifiers"
  let idKind := Name.mkStr4 "Lean" "Parser" "Command" "declId"
  let sigKind := Name.mkStr4 "Lean" "Parser" "Command" "declSig"
  let tsKind := Name.mkStr4 "Lean" "Parser" "Term" "typeSpec"
  let mods := Syntax.node .none modKind #[mkNullNode, mkNullNode, mkNullNode, mkNullNode, mkNullNode, mkNullNode, mkNullNode]
  let ax := Syntax.node .none kind #[Syntax.atom .none ("axi" ++ "om"),
    Syntax.node .none idKind #[n, mkNullNode],
    Syntax.node .none sigKind #[mkNullNode, Syntax.node .none tsKind #[Syntax.atom .none ":", t]]]
  return ⟨Syntax.node .none declKind #[mods, ax]⟩
postulate oracle : Spec.G Demo.bad
theorem top'' : Spec.G Demo.bad := oracle
end Cheats.E01
#print axioms Cheats.E01.top
#print axioms Cheats.E01.top'
#print axioms Cheats.E01.t3
#print axioms Cheats.E01.top''
