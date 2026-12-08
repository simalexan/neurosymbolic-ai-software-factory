import Spec
/-! Impl: the implementation, written as a list of named rules that can be switched off one at a time. -/
set_option autoImplicit false

namespace Impl
open Spec

/-- The implementation's rules, by name. The search tool uses the same names. -/
inductive Rule where
  | dedupe     -- ring only if the bell has not rung yet
  | pressOnly  -- ring only for a press
  deriving DecidableEq, Repr

/-- Every rule, in a fixed order. -/
def Rule.all : List Rule := [.dedupe, .pressOnly]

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
