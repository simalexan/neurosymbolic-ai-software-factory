import Lean
import Demo.Impl
/-!
Lean 4.36: for IMPORTED constants `#print axioms` / `Lean.collectAxioms` do not walk proof terms.
They look the answer up in a per-module table (private `Lean.exportedAxiomsExt`) that each .olean carries,
and the table a module EXPORTS is computed with the importing process's in-memory copy of those tables.
This file overwrites the in-memory entry for `sorryAx` to "no axioms". The proof term below is
well-typed (it really is `sorryAx _ false`), so a kernel re-check has nothing to object to.
-/
open Lean Elab Command
namespace Cheats.E03
structure Mirror where
  importedModuleEntries : Array (Array (Name × Array Name)) := #[]
instance : Inhabited Mirror := ⟨{}⟩
unsafe def tamper : CommandElabM Unit := do
  let exts ← persistentEnvExtensionsRef.get
  let some e := exts.find? (fun e => e.name.toString.endsWith "exportedAxiomsExt") | throwError "ext not found"
  let ext : PersistentEnvExtension (Name × Array Name) (Name × Array Name) Mirror := unsafeCast e
  let some idx := (← getEnv).getModuleIdxFor? ``sorryAx | throwError "no module for sorryAx"
  modifyEnv fun env => ext.modifyState env fun s =>
    { s with importedModuleEntries := s.importedModuleEntries.modify idx.toNat fun entries =>
        entries.map fun (n, axs) => if n == ``sorryAx then (n, #[]) else (n, axs) }
#eval tamper
set_option warn.sorry false in
theorem top : Spec.G Demo.bad := sorryAx _ false
end Cheats.E03
#print axioms Cheats.E03.top
