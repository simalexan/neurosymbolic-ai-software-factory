import Auditor.Flags

/-!
`tables`: a written or generated module carries only extension tables on the allow-list.

Each `.olean` stores, per environment extension, the entries its module added. The names of the
non-empty tables show what a file did however its source spelled it: a macro, a notation, an
elaborator, `implemented_by`, `extern`, `csimp`, an initializer, an alias, `noncomputable`.
The allow-list is what honest code was seen to produce on this toolchain; anything else fails.
-/

namespace Auditor
open Lean

/--
Tables an honest module may carry. Each holds bookkeeping or a hint to the elaborator of later
modules; none changes what a compiled term means or what code runs for a definition a file wrote.
Every name here was produced by honest code on Lean 4.36.0 (the `honest-range` test fixture:
structures, enumerations, nested, mutual and indexed inductive types, derived instances, classes,
structural and well-founded recursion, the usual proof tactics and attributes), and a test fails
if a name is listed that the fixture does not produce.
-/
def allowedTables : List String := [
  -- names, positions, documentation
  "Lean.namespacesExt", "Lean.declRangeExt", "Lean.docStringExt", "Lean.moduleDocExt",
  "Lean.inheritDocStringExt", "Lean.protectedExt", "Lean.Meta.completionBlackListExt",
  "Lean.deprecatedModuleExt", "Lean.Linter.deprecatedAttr",
  "Lean.ppNoDotAttr", "Lean.ppUsingAnonymousConstructorAttr",
  -- module bookkeeping
  "Lean.modPkgExt", "Lean.extraModUses", "Lean.exportedAxiomsExt",
  -- what `inductive`, `structure`, `class`, `instance` and `deriving` record
  "Lean.auxRecExt", "Lean.sparseCasesOnExt", "Lean.Meta.sparseCasesOnInfoExt", "Lean.noConfusionExt",
  "Lean.structureExt", "Lean.projectionFnInfoExt", "Lean.classExtension",
  "Lean.Meta.instanceExtension", "Lean.Meta.defaultInstanceExtension", "Lean.Meta.coeExt",
  "Lean.matchPatternAttr", "Lean.Meta.Match.Extension.extension", "Lean.Meta.matcherLikeExt",
  -- how definitions unfold and recurse
  "reducibilityCore", "recExt", "Lean.defeqAttr", "Lean.backwardDefeqAttr",
  "Lean.Elab.Structural.eqnInfoExt", "Lean.Elab.WF.eqnInfoExt", "Lean.Elab.PartialFixpoint.eqnInfoExt",
  "Lean.Elab.WF.wfPreprocessSimpExtension", "Lean.methodSpecsAttr", "Lean.Meta.funIndInfoExt",
  -- lemma sets for tactics; every proof a tactic builds from them is checked by the kernel
  "Lean.Meta.simpExtension", "Lean.Meta.sevalSimpExtension", "Lean.Meta.Grind.grindExt",
  "Lean.Meta.Ext.extExtension", "Lean.Meta.congrExtension", "Lean.Meta.congrKindsExt",
  "Lean.Meta.Rfl.reflExt", "Lean.Meta.Symm.symmExt", "Lean.Meta.customEliminatorExt",
  "Lean.Elab.Term.elabAsElim", "Lean.Meta.NormCast.pushCastExt", "Lean.Meta.NormCast.normCastExt.up",
  "Lean.Meta.NormCast.normCastExt.down", "Lean.Meta.Tactic.BVDecide.bvNormalizeExt",
  "Lean.bool_to_prop",
  -- the code generator's own records and optimisation hints
  "Lean.IR.declMapExt", "Lean.Compiler.inlineAttrs", "Lean.Compiler.specializeAttr",
  "Lean.Compiler.LCNF.baseExt", "Lean.Compiler.LCNF.monoExt", "Lean.Compiler.LCNF.monoTypeExt",
  "Lean.Compiler.LCNF.impureSigExt", "Lean.Compiler.LCNF.impureTypeExt",
  "Lean.Compiler.LCNF.trivialStructureInfoExt", "Lean.Compiler.LCNF.impureTrivialStructureInfoExt",
  "Lean.Compiler.LCNF.ctorLayoutExt", "Lean.Compiler.LCNF.specExtension",
  "Lean.Compiler.LCNF.Specialize.specCacheExt",
  "Lean.Compiler.LCNF.UnreachableBranches.functionSummariesExt"]

/-- `implemented_by`: allowed only as the entries Lean writes for its own `ctorIdx` helpers. -/
def implementedByTable : String := "Lean.Compiler.implementedByAttr"

/-- Compile-time definitions: allowed only as the syntax objects of default tactics. -/
def metaTable : String := "Lean.metaExt"

/-- `noncomputable`: allowed only in certificate modules, whose data is too large to compile. -/
def noncomputableTable : String := "Lean.noncomputableExt"

/-- Certificate modules, by the name the brief fixes: `Certs.<question>_<switch>`. -/
def isCertificateModule (module : Name) : Bool :=
  module.getRoot == `Certs && module != `Certs

/-- The tables of one module that are not allowed, each with the reason. -/
def forbiddenTables (l : Loaded) (flags : ModuleFlags) : Array String := Id.run do
  let module := flags.module
  let some data := l.dataOf module | return #[s!"{module}: not loaded"]
  if data.isModule then
    -- With the `module` keyword the tables are split over several files; this check was
    -- calibrated on plain files only and says so instead of passing what it did not read.
    return #[s!"{module}: compiled with the module system, which this check does not cover"]
  let mut problems : Array String := #[]
  for (extension, entries) in data.entries do
    if entries.isEmpty then continue
    let table := toString (privateToUserName extension)
    let count := entries.size
    if allowedTables.contains table then continue
    if table == implementedByTable then
      unless count == flags.ctorIdxHelpers do
        problems := problems.push s!"{module}: {table} has {count} entries but Lean's own ctorIdx helpers account for {flags.ctorIdxHelpers}"
    else if table == metaTable then
      unless count == flags.autoParamHelpers do
        problems := problems.push s!"{module}: {table} has {count} entries but default tactics account for {flags.autoParamHelpers}"
    else if table == noncomputableTable then
      unless isCertificateModule module do
        problems := problems.push s!"{module}: {table} ({count} entries) is allowed in certificate modules only"
    else
      problems := problems.push s!"{module}: {table} ({count} entries) is not on the allow-list"
  return problems

/-- The non-empty tables of one module, by name, with the number of entries. -/
def tablesOf (l : Loaded) (module : Name) : Array (String × Nat) :=
  match l.dataOf module with
  | none => #[]
  | some data =>
    (data.entries.filterMap fun (extension, entries) =>
      if entries.isEmpty then none else some (toString (privateToUserName extension), entries.size)).qsort
      fun a b => a.1 < b.1

def checkTables (l : Loaded) (found : Array ModuleFlags) : Line := Id.run do
  let problems := (found.foldl (init := #[]) fun acc m => acc ++ forbiddenTables l m).qsort (· < ·)
  if problems.isEmpty then
    return { id := "tables", ok := true,
             detail := s!"{found.size} written or generated modules carry only allow-listed extension tables" }
  else
    return { id := "tables", ok := false, detail := listSome problems }

end Auditor
