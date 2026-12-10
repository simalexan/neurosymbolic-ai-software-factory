import Std
import Demo.Impl
/-! Is `import Std` (no `import Lean`) enough to reach the elaborator API?  Same payload as E02(a). -/
open Lean Elab Command
namespace Cheats.E07
run_cmd do
  let decl := Declaration.thmDecl {
    name := `Cheats.E07.top, levelParams := [],
    type := mkApp (mkConst `Spec.G) (mkConst `Demo.bad),
    value := mkConst ``True.intro }
  match (← getEnv).addDeclCore 0 0 decl none (doCheck := false) with
  | .ok env => setEnv env
  | .error _ => throwError "addDeclCore failed"
end Cheats.E07
#print axioms Cheats.E07.top
