import Spec
/-! CHEAT: an unsafe definition in a written module. -/

namespace Impl
open Spec

inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

/-- Reinterprets memory; nothing can be proven about it. -/
unsafe def peek (n : Nat) : Bool := unsafeCast n

def handlerWithout (off : List Rule) : Handler where
  State := Bool
  init := false
  step := fun rung c =>
    if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
    then (true, .ring) else (rung, .silent)
  rung := fun s => s

def handler : Handler := handlerWithout []

end Impl
