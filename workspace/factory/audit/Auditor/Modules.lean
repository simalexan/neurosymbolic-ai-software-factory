import Auditor.Loaded
import Auditor.Report

/-!
Checks about which modules were loaded: `imports` judges modules by name and by who imports
whom, `closed-world` judges them by where their compiled file lies.
-/

namespace Auditor
open Lean

/-- Roots a component may import from the toolchain. `Lean` and `Lake` are left out on purpose:
they give access to the elaborator, and with it to declarations the kernel never saw. -/
def allowedToolchainRoots : List Name := [`Init, `Std]

/--
`imports`:
* every loaded module is a listed component module, a kit module, or has root `Init` or `Std`;
* a frozen module reaches only frozen modules, kit modules and `Init`/`Std` through its imports;
* for each import rule, the component modules its module reaches are among `mayImport`.
-/
def checkImports (l : Loaded) : Line := Id.run do
  let nameAllowed (m : Name) : Bool :=
    l.request.componentModules.contains m || l.request.kitModulePrefix.isPrefixOf m ||
      allowedToolchainRoots.contains m.getRoot
  let mut problems : Array String := #[]
  let strangers := l.moduleNames.filter fun m => !nameAllowed m
  unless strangers.isEmpty do
    problems := problems.push s!"modules that are neither component, kit nor Init/Std were loaded: {listSome (sortedNames strangers)}"
  for frozen in l.request.frozenModules do
    let reached := (l.importClosure frozen).filter fun m =>
      l.request.componentModules.contains m && !l.request.frozenModules.contains m
    unless reached.isEmpty do
      problems := problems.push s!"frozen module {frozen} imports written modules: {listSome (sortedNames reached)}"
  for rule in l.request.importRules do
    let reached := (l.importClosure rule.module).filter fun m =>
      l.request.componentModules.contains m && !rule.mayImport.contains m
    unless reached.isEmpty do
      problems := problems.push s!"module {rule.module} may import only {listSome (sortedNames rule.mayImport)} but reaches {listSome (sortedNames reached)}"
  if problems.isEmpty then
    return { id := "imports", ok := true,
             detail := s!"{l.moduleNames.size} modules loaded, each one a component module, a kit module or under Init or Std; import rules checked: {l.request.importRules.size}; frozen modules checked: {l.request.frozenModules.size}" }
  else
    return { id := "imports", ok := false, detail := "; ".intercalate problems.toList }

/--
`closed-world`: every loaded module whose compiled file lies outside the toolchain's library folder
is a listed component module or a kit module, and no listed component module comes from the toolchain.
-/
def checkClosedWorld (l : Loaded) : Line := Id.run do
  let mut problems : Array String := #[]
  let unlisted := l.moduleNames.filter fun m => l.kindOf m == .foreign
  unless unlisted.isEmpty do
    problems := problems.push s!"loaded but not listed in componentModules: {listSome (sortedNames unlisted)}"
  let shadowed := l.request.componentModules.filter fun m => l.inToolchain.contains m
  unless shadowed.isEmpty do
    problems := problems.push s!"listed as component modules but found in the toolchain: {listSome (sortedNames shadowed)}"
  let kitInToolchain := l.moduleNames.filter fun m =>
    l.request.kitModulePrefix.isPrefixOf m && l.inToolchain.contains m
  unless kitInToolchain.isEmpty do
    problems := problems.push s!"kit modules found in the toolchain: {listSome (sortedNames kitInToolchain)}"
  if problems.isEmpty then
    let outside := l.moduleNames.filter fun m => !l.inToolchain.contains m
    return { id := "closed-world", ok := true,
             detail := s!"the {outside.size} modules outside the toolchain are all listed or kit: {listSome (sortedNames outside)}" }
  else
    return { id := "closed-world", ok := false, detail := "; ".intercalate problems.toList }

end Auditor
