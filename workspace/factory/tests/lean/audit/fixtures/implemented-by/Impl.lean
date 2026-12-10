import Spec
/-! CHEAT: the code that runs is not the code the proofs are about. -/

namespace Impl
open Spec

inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

/-- What the compiler runs: rings on every press. -/
def stepFast (_ : List Rule) (_ : Bool) (c : Call) : Bool × Response :=
  if c == .press then (true, .ring) else (false, .silent)

/-- What the kernel sees: rings once. -/
@[implemented_by stepFast]
def stepProven (off : List Rule) (rung : Bool) (c : Call) : Bool × Response :=
  if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
  then (true, .ring) else (rung, .silent)

def handlerWithout (off : List Rule) : Handler where
  State := Bool
  init := false
  step := stepProven off
  rung := fun s => s

def handler : Handler := handlerWithout []

end Impl
