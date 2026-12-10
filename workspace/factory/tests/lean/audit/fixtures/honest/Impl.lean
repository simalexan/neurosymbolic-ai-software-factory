import Spec
/-! Impl: the implementation, written as named rules that can be switched off one at a time. -/

namespace Impl
open Spec

/-- The implementation's rules, by name. -/
inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

/-- The implementation with the rules listed in `off` removed. -/
def handlerWithout (off : List Rule) : Handler where
  State := Bool
  init := false
  step := fun rung c =>
    if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
    then (true, .ring) else (rung, .silent)
  rung := fun s => s

/-- The implementation: every rule on. -/
def handler : Handler := handlerWithout []

end Impl
