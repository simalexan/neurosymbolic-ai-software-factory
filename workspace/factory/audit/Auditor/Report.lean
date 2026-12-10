import Lean.Data.Json

/-!
Output: one JSON object per line on stdout, `{"id": ..., "ok": ..., "detail": ...}`.

Nothing here may depend on the machine or the moment: no absolute path, no time, no process id.
The gate copies these lines into its verdict, and the same files must give the same bytes.
-/

namespace Auditor
open Lean

structure Line where
  id : String
  ok : Bool
  detail : String

/-- Longest detail a line carries. Kernel messages and expressions can be arbitrarily long. -/
def maxDetail : Nat := 1500

def clip (s : String) : String :=
  if s.length ≤ maxDetail then s else (s.take maxDetail).toString ++ " … (cut)"

/-- Keys in the order the brief gives them; strings escaped by Lean's JSON printer. -/
def Line.render (l : Line) : String :=
  "{\"id\":" ++ (Json.str l.id).compress ++ ",\"ok\":" ++ (if l.ok then "true" else "false") ++
    ",\"detail\":" ++ (Json.str (clip l.detail)).compress ++ "}"

/-- The audit keeps one fact between checks: how many lines failed. -/
abbrev AuditM := StateRefT Nat IO

def emit (line : Line) : AuditM Unit := do
  unless line.ok do modify (· + 1)
  let out ← IO.getStdout
  out.putStrLn line.render
  -- A crash in a later check must not swallow the lines already decided.
  out.flush

/-- A name as the request spelled it. Check ids are built from it, so no escaping may creep in. -/
def plainName (name : Name) : String := name.toString (escape := false)

/-- Names in a fixed order, for details. -/
def sortedNames (names : Array Name) : Array String :=
  (names.map toString).qsort (· < ·)

/-- At most `limit` items, then a count of the rest, so a detail stays readable. -/
def listSome (items : Array String) (limit : Nat := 12) : String :=
  if items.size ≤ limit then ", ".intercalate items.toList
  else ", ".intercalate (items.extract 0 limit).toList ++ s!" and {items.size - limit} more"

/--
Runs one check. An exception inside a check becomes a failing line of that check, so the checks
after it still run and still report.
-/
def guarded (id : String) (check : IO Line) : AuditM Unit := do
  let line ← try check catch e => pure { id, ok := false, detail := s!"the check itself failed: {e}" }
  emit line

end Auditor
