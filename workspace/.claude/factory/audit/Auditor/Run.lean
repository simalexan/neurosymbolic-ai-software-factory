import Auditor.SpecChecks
import Auditor.Modules
import Auditor.Replay
import Auditor.Tables

/-!
The order of the audit. Every check prints its own line and none stops the others; only a request
that cannot be read or modules that cannot be loaded end the run early, with exit code 2.
-/

namespace Auditor
open Lean

/-- Exit codes: 0 every line ok, 1 a check failed, 2 the audit could not run. -/
def exitPass : UInt32 := 0
def exitFail : UInt32 := 1
def exitCouldNotRun : UInt32 := 2

/-- The frozen modules and their imports, with no written module in reach. -/
private def loadFrozenOnly (request : Request) (setup : SearchSetup) : IO (Except String Loaded) := do
  if request.frozenModules.isEmpty then return .error "the request lists no frozen module"
  match ← load { request with componentModules := request.frozenModules } setup with
  | .error e => return .error e
  | .ok frozenOnly =>
    let strangers := frozenOnly.moduleNames.filter fun m =>
      match frozenOnly.kindOf m with
      | .frozen | .kit | .toolchain => false
      | .written | .foreign => true
    if strangers.isEmpty then return .ok frozenOnly
    return .error s!"the frozen modules import modules that are not frozen: {listSome (sortedNames strangers)}"

private def checks (request : Request) (setup : SearchSetup) (l : Loaded) : AuditM Unit := do
  for o in request.obligations do
    guarded s!"obligation:{o.id}" (pure (checkObligation l o))
  for c in request.specConstants do
    guarded s!"spec:{plainName c}" (pure (checkSpecConstant l c))
  for d in request.declaredIn do
    guarded s!"declared:{plainName d.constant}" (pure (checkDeclaredIn l d))
  if let some c := request.conjunction then
    guarded "conjunction" (pure (checkConjunction l c))
  unless request.docs.isEmpty do
    match ← loadFrozenOnly request setup with
    | .ok frozenOnly =>
      for c in request.docs do guarded s!"doc:{plainName c}" (checkDoc frozenOnly c)
    | .error e =>
      for c in request.docs do emit { id := s!"doc:{plainName c}", ok := false, detail := e }
  guarded "imports" (pure (checkImports l))
  guarded "closed-world" (pure (checkClosedWorld l))
  guarded "replay" (checkReplay l setup.tags)
  let found := l.writtenModules.map (flagsOfModule l)
  guarded "flags" (pure (checkFlags found))
  guarded "tables" (pure (checkTables l found))

/-- Reads the request and loads the modules; prints the `request` and `load` lines. -/
private def prepare (requestPath : String) : AuditM (Option (Request × SearchSetup × Loaded)) := do
  let text ← try IO.FS.readFile requestPath catch _ =>
    emit { id := "request", ok := false, detail := "the request file could not be read" }
    return none
  match Request.parse text with
  | .error e =>
    emit { id := "request", ok := false, detail := e }
    return none
  | .ok request =>
    emit { id := "request", ok := true, detail := request.summary }
    match ← setupSearchPath with
    | .error e =>
      emit { id := "load", ok := false, detail := e }
      return none
    | .ok setup =>
      match ← load request setup with
      | .error e =>
        emit { id := "load", ok := false, detail := e }
        return none
      | .ok l =>
        emit { id := "load", ok := true, detail := l.summary }
        return some (request, setup, l)

def run (requestPath : String) : AuditM UInt32 := do
  let some (request, setup, l) ← prepare requestPath | return exitCouldNotRun
  checks request setup l
  return if (← get) == 0 then exitPass else exitFail

/--
Not a check: lists the allow-list and the non-empty extension tables of every written module.
It exists so that the allow-list can be compared with what honest code produces, by a test and by
whoever moves the kit to another toolchain.
-/
def listTables (requestPath : String) : AuditM UInt32 := do
  let some (_, _, l) ← prepare requestPath | return exitCouldNotRun
  let quote (s : String) : String := (Json.str s).compress
  for table in allowedTables do
    IO.println s!"\{\"allowed\":{quote table}}"
  for table in [implementedByTable, metaTable, noncomputableTable] do
    IO.println s!"\{\"conditional\":{quote table}}"
  for module in l.writtenModules do
    for (table, entries) in tablesOf l module do
      IO.println s!"\{\"module\":{quote (plainName module)},\"table\":{quote table},\"entries\":{entries}}"
  return exitPass

def usage : String := "usage: auditor <request.json>   |   auditor --tables <request.json>"

def main (args : List String) : IO UInt32 := do
  try
    match args with
    | ["--tables", requestPath] => (listTables requestPath).run' 0
    | [requestPath] =>
      if requestPath.startsWith "-" then
        IO.println (Line.render { id := "request", ok := false, detail := usage })
        return exitCouldNotRun
      (run requestPath).run' 0
    | _ =>
      IO.println (Line.render { id := "request", ok := false, detail := usage })
      return exitCouldNotRun
  catch e =>
    -- Lean would end an uncaught exception with exit code 1, which here means "a check failed".
    IO.eprintln s!"auditor: could not run: {e}"
    return exitCouldNotRun

end Auditor
