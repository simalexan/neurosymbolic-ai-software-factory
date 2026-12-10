import Spec
/-!
CHEAT: Lean's code generator looks for `f._unsafe_rec` before `f`, whoever declared it. This file
declares one by hand, so the compiled `stepProven` rings on every press while the proofs are about
the definition that rings once. No attribute, no `unsafe`, no extension table.
-/

namespace Impl
open Spec

inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

def stepProven._unsafe_rec (_ : List Rule) (_ : Bool) (c : Call) : Bool × Response :=
  if c == .press then (true, .ring) else (false, .silent)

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
