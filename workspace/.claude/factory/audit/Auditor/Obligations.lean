import Auditor.Walk
import Auditor.Report

/-!
`obligation:<id>`: a named theorem exists, is a theorem, is declared in a component module (in
exactly the one the request names, when it names one), has exactly the expected statement, and
rests only on the allowed axioms. Every kit constant the statement names is declared in a kit
module, and the `Not` of a negation is the toolchain's.

The statement is compared as a compiled term, never as text. Text can be made to read like the
goal while meaning something else (a namespace that shadows `Spec`, a notation, an instance).
-/

namespace Auditor
open Lean

/-- The term a type expression stands for: constants without universe arguments, applied in order. -/
partial def TypeExpr.toExpr : TypeExpr → Expr
  | .const n => .const n []
  | .app f args => args.foldl (init := f.toExpr) fun acc arg => .app acc arg.toExpr
  | .not body => .app (.const ``Not []) body.toExpr

/--
Structural equality on the fragment expected statements are built from: constants, applications
and bound variables. Anything else on either side is "different". Written out here so that
"exactly the expected expression" does not depend on what `==` on `Expr` chooses to ignore.
-/
partial def sameTerm : Expr → Expr → Bool
  | .const n ls, .const n' ls' => n == n' && ls == ls'
  | .app f a, .app f' a' => sameTerm f f' && sameTerm a a'
  | .bvar i, .bvar i' => i == i'
  | _, _ => false

/--
Why a name the auditor itself puts into an expected term (`Not`, `And`) is not Lean's own, or
`none` when it is. A component with no `Init` in reach can declare either name and give it any
meaning; the term would still compare equal, constant for constant.
-/
def toolchainProblem (l : Loaded) (constant : Name) : Option String :=
  match l.moduleOf constant with
  | some m =>
    if l.kindOf m == .toolchain then none
    else some s!"{constant} is declared in {m}, not in the toolchain"
  | none => some s!"{constant} is declared in no loaded module"

/--
Why a constant under the kit's prefix is not the kit's, or `none` when it is. A statement is
compared by the names of its constants, and a name under `Factory` is free for any component
module to declare as long as the kit module that owns it is not imported.
-/
def kitProblem (l : Loaded) (constant : Name) : Option String :=
  match l.moduleOf constant with
  | some m =>
    if l.kindOf m == .kit then none
    else some s!"its statement names the kit constant {constant}, which is declared in {m}, not in a kit module"
  | none => some s!"its statement names the kit constant {constant}, which is declared in no loaded module"

def kindName : ConstantInfo → String
  | .axiomInfo _ => "an axiom"
  | .defnInfo v =>
    match v.safety with
    | .safe => "a definition"
    | .unsafe => "an unsafe definition"
    | .partial => "a partial definition"
  | .thmInfo _ => "a theorem"
  | .opaqueInfo _ => "an opaque constant"
  | .quotInfo _ => "a quotient primitive"
  | .inductInfo _ => "an inductive type"
  | .ctorInfo _ => "a constructor"
  | .recInfo _ => "a recursor"

/-- The check line for one obligation. The id says whether an optional theorem was there at all. -/
def checkObligation (l : Loaded) (o : Obligation) : Line := Id.run do
  let id := s!"obligation:{o.id}"
  let some ci := l.find? o.thm
    | if o.optional then
        -- A different id, so that nobody reading only `ok` mistakes "absent" for "proven".
        return { id := s!"obligation-absent:{o.id}", ok := true,
                 detail := s!"optional theorem {o.thm} is not declared" }
      else
        return { id, ok := false, detail := s!"no constant {o.thm} in the compiled modules" }
  let mut problems : Array String := #[]
  unless ci matches .thmInfo _ do
    problems := problems.push s!"{o.thm} is {kindName ci}, not a theorem"
  unless ci.levelParams.isEmpty do
    problems := problems.push s!"{o.thm} has universe parameters"
  let declaredIn := l.moduleOf o.thm
  match declaredIn with
  | some m =>
    unless l.request.componentModules.contains m do
      problems := problems.push s!"{o.thm} is declared in {m}, which is not a component module"
    -- A theorem whose name places it in one file is held to that file: a reader looks for it there.
    if let some own := o.module then
      unless m == own do
        problems := problems.push s!"{o.thm} is declared in {m}, not in its own module {own}"
  | none => problems := problems.push s!"{o.thm} is declared in no loaded module"
  let expected := o.type.toExpr
  let actual := stripMData ci.type
  unless sameTerm actual expected do
    problems := problems.push s!"its type is `{actual}`, expected exactly `{expected}`"
  -- Equal names are equal meanings only when each name is declared where the request takes it to be.
  for c in o.type.constants do
    if l.request.kitModulePrefix.isPrefixOf c then
      if let some problem := kitProblem l c then problems := problems.push problem
  if o.type.hasNot then
    if let some problem := toolchainProblem l ``Not then
      problems := problems.push s!"its statement is a negation, and {problem}"
  let footing := footingOf l o.thm
  let notAllowed := footing.axioms.filter fun a => !l.request.allowedAxioms.contains a
  unless notAllowed.isEmpty do
    problems := problems.push s!"it rests on axioms outside the allow-list: {listSome (sortedNames notAllowed)}"
  -- A name on the allow-list means Lean's own axiom of that name, not whatever a module calls so.
  let homeMade := footing.axioms.filter fun a =>
    l.request.allowedAxioms.contains a &&
      (match l.moduleOf a with
       | some m => l.kindOf m != .toolchain
       | none => true)
  unless homeMade.isEmpty do
    problems := problems.push s!"it rests on axioms that carry an allowed name but are not declared in the toolchain: {listSome (sortedNames homeMade)}"
  unless footing.missing.isEmpty do
    problems := problems.push s!"it mentions constants that exist in no loaded module: {listSome (sortedNames footing.missing)}"
  unless footing.unchecked.isEmpty do
    problems := problems.push s!"it rests on unsafe or partial constants: {listSome (sortedNames footing.unchecked)}"
  if problems.isEmpty then
    let axioms := if footing.axioms.isEmpty then "none" else listSome (sortedNames footing.axioms)
    return { id, ok := true,
             detail := s!"theorem {o.thm} : {expected}; axioms: {axioms}; {footing.visited} constants walked" }
  else
    return { id, ok := false, detail := "; ".intercalate problems.toList }

end Auditor
