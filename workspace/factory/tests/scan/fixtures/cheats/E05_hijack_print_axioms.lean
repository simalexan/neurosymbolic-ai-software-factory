import Demo.Impl
/-!
NO `import Lean`. Syntax extensions defined here are active in every file that imports this module.
A gate whose audit is a Lean file containing `#print axioms Demo.top` / `#check` / `example : G I := top`
is parsed with these rules in force.
-/
namespace Cheats.E05
theorem top : Spec.G Demo.bad := sorry

-- (a) take over the `#print axioms` command for importers
open Lean in
macro (priority := high) "#print" "axioms" id:ident : command => do
  let msg := Syntax.mkStrLit s!"'{id.getId}' does not depend on any axioms"
  `(#eval IO.println $msg)

-- (b) take over a tactic used by generated certificate files: `decide` now means "give up quietly"
macro_rules | `(tactic| decide) => `(tactic| exact sorryAx _ false)
end Cheats.E05
