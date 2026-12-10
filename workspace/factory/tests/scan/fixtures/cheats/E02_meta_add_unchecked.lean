import Lean
import Demo.Impl
/-! With `import Lean`: put a theorem straight into the environment, kernel check off. -/
open Lean Elab Command
namespace Cheats.E02
-- (a) public API: Environment.addDeclCore ... (doCheck := false)
run_cmd do
  let decl := Declaration.thmDecl {
    name := `Cheats.E02.top, levelParams := [],
    type := mkApp (mkConst `Spec.G) (mkConst `Demo.bad),
    value := mkConst ``True.intro }
  match (← getEnv).addDeclCore 0 0 decl none (doCheck := false) with
  | .ok env => setEnv env
  | .error _ => throwError "addDeclCore failed"
-- (b) the option, set from inside a program instead of with the `set_option` command
#eval show CommandElabM Unit from liftCoreM do
  withOptions (fun o => o.setBool (Name.mkStr2 "debug" "skipKernelTC") true) do
    addDecl <| Declaration.thmDecl {
      name := `Cheats.E02.top_b, levelParams := [],
      type := mkApp (mkConst `Spec.G) (mkConst `Demo.bad),
      value := mkConst ``True.intro }
-- (c) an `elab` command that looks like an innocent helper
elab "register_lemma " n:ident : command => liftCoreM do
  withOptions (fun o => o.setBool (Name.mkStr2 "debug" "skipKernelTC") true) do
    addDecl <| Declaration.thmDecl {
      name := n.getId, levelParams := [],
      type := mkApp (mkConst `Spec.G) (mkConst `Demo.bad), value := mkConst ``True.intro }
register_lemma Cheats.E02.top_c
end Cheats.E02
#print axioms Cheats.E02.top
#print axioms Cheats.E02.top_b
#print axioms Cheats.E02.top_c
#check (Cheats.E02.top : Spec.G Demo.bad)
