import Auditor.Run

/-!
The stand-alone auditor. Usage: `auditor <request.json>`, with `LEAN_SYSROOT` and `LEAN_PATH` set
(or under `lake env`). See README.md for the request format, the check ids and the exit codes.
-/

def main (args : List String) : IO UInt32 := Auditor.main args
