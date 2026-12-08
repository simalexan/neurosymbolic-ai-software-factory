import Lean.DocString
import Auditor.Obligations

/-!
Checks about the frozen statements themselves: where they are declared (`spec:<constant>`), that
the top statement is the conjunction of the goals (`conjunction`), and the sentence each one
carries (`doc:<constant>`). And one about constants of written modules: where the request says
they must be declared (`declared:<constant>`).
-/

namespace Auditor
open Lean

/-- `spec:<constant>`: declared in a frozen module, and so is everything its meaning depends on,
kit and toolchain aside. -/
def checkSpecConstant (l : Loaded) (constant : Name) : Line := Id.run do
  let id := s!"spec:{plainName constant}"
  if (l.find? constant).isNone then
    return { id, ok := false, detail := s!"no constant {constant} in the compiled modules" }
  let declaredIn := l.moduleOf constant
  let inFrozen := match declaredIn with
    | some m => l.request.frozenModules.contains m
    | none => false
  unless inFrozen do
    let place := match declaredIn with
      | some m => s!"module {m}"
      | none => "no loaded module"
    return { id, ok := false, detail := s!"{constant} is declared in {place}, not in a frozen module" }
  let meaning := meaningOf l constant
  let mut problems : Array String := #[]
  unless meaning.outside.isEmpty do
    problems := problems.push s!"its meaning depends on constants declared outside the frozen modules, the kit and the toolchain: {listSome (sortedNames meaning.outside)}"
  unless meaning.missing.isEmpty do
    problems := problems.push s!"its meaning mentions constants that exist in no loaded module: {listSome (sortedNames meaning.missing)}"
  if problems.isEmpty then
    return { id, ok := true,
             detail := s!"declared in {declaredIn.getD .anonymous}; its meaning rests on {meaning.frozen} frozen, {meaning.kit} kit and {meaning.toolchain} toolchain constants" }
  else
    return { id, ok := false, detail := "; ".intercalate problems.toList }

/--
`declared:<constant>`: the constant exists and is declared in exactly the named component module.
For constants of written modules that a request names and that are the claim itself (the model's
state, event, machine and predicates): the request can at least say where they must be written.
-/
def checkDeclaredIn (l : Loaded) (d : DeclaredIn) : Line := Id.run do
  let id := s!"declared:{plainName d.constant}"
  if (l.find? d.constant).isNone then
    return { id, ok := false, detail := s!"no constant {d.constant} in the compiled modules" }
  match l.moduleOf d.constant with
  | some m =>
    if m == d.module then
      return { id, ok := true, detail := s!"declared in {m}" }
    else
      return { id, ok := false, detail := s!"{d.constant} is declared in module {m}, not in {d.module}" }
  | none =>
    return { id, ok := false, detail := s!"{d.constant} is declared in no loaded module, not in {d.module}" }

/-- `p₁ x ∧ (p₂ x ∧ … pₙ x)` with `x` the bound variable of the enclosing function. -/
private def conjunctionBody (parts : List Name) : Expr :=
  let applied (p : Name) : Expr := .app (.const p []) (.bvar 0)
  match parts with
  | [] => .const ``True []
  | [p] => applied p
  | p :: rest => .app (.app (.const ``And []) (applied p)) (conjunctionBody rest)

/-- `conjunction`: the value of `of` is exactly `fun x => p₁ x ∧ … ∧ pₙ x`, in the order given. -/
def checkConjunction (l : Loaded) (c : Conjunction) : Line := Id.run do
  let id := "conjunction"
  let some ci := l.find? c.of
    | return { id, ok := false, detail := s!"no constant {c.of} in the compiled modules" }
  let .defnInfo dv := ci
    | return { id, ok := false, detail := s!"{c.of} is {kindName ci}, not a definition" }
  unless dv.safety == .safe && dv.levelParams.isEmpty do
    return { id, ok := false, detail := s!"{c.of} is not a plain definition without universe parameters" }
  -- With one part there is no `And` in the expected term and nothing to ask about it.
  if c.parts.size ≥ 2 then
    if let some problem := toolchainProblem l ``And then
      return { id, ok := false, detail := s!"the conjunction is built with And, and {problem}" }
  let expectedText := " ∧ ".intercalate (c.parts.toList.map fun p => s!"{p} x")
  match stripMData dv.value with
  | .lam _ _ body _ =>
    if sameTerm body (conjunctionBody c.parts.toList) then
      return { id, ok := true, detail := s!"{c.of} = fun x => {expectedText}" }
    else
      return { id, ok := false,
               detail := s!"{c.of} is not the conjunction of its parts: its body is `{body}`, expected `{expectedText}` (x is the bound variable #0)" }
  | other =>
    return { id, ok := false, detail := s!"{c.of} is not a function of one argument: its value is `{other}`" }

/--
`doc:<constant>`: the doc string, word for word, in `detail`. `frozenOnly` is an environment that
holds the frozen modules and their imports and nothing else, so no written module is in reach.
-/
def checkDoc (frozenOnly : Loaded) (constant : Name) : IO Line := do
  let id := s!"doc:{plainName constant}"
  if (frozenOnly.find? constant).isNone then
    return { id, ok := false, detail := s!"no constant {constant} with only the frozen modules loaded" }
  let inFrozen := match frozenOnly.moduleOf constant with
    | some m => frozenOnly.request.frozenModules.contains m
    | none => false
  unless inFrozen do
    return { id, ok := false, detail := s!"{constant} is not declared in a frozen module" }
  match ← findSimpleDocString? frozenOnly.env constant (includeBuiltin := false) with
  | some doc => return { id, ok := true, detail := doc }
  | none => return { id, ok := false, detail := s!"{constant} has no doc string" }

end Auditor
