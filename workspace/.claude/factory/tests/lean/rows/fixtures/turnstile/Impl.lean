import Spec
/-! Impl: the turnstile, as a list of named rules that can be switched off one at a time. Its memory is the number of unused coins. -/
set_option autoImplicit false

namespace Impl
open Spec

/-- The implementation's rules, by name. -/
inductive Rule where
  | openOnCoin  -- a coin unlocks the arm
  | useCoin     -- a push through the unlocked arm uses one coin
  deriving DecidableEq, Repr

/-- The implementation with the rules listed in `off` removed. -/
def handlerWithout (off : List Rule) : Handler where
  State := Nat
  init := 0
  step := fun unused c =>
    match c with
    | .coin =>
      if off.contains .openOnCoin then (unused + 1, if unused > 0 then .unlocked else .locked)
      else (unused + 1, .unlocked)
    | .push =>
      if unused > 0 then
        if off.contains .useCoin then (unused, .unlocked)
        else (unused - 1, if unused - 1 > 0 then .unlocked else .locked)
      else (0, .locked)

/-- The implementation: every rule on. -/
def handler : Handler := handlerWithout []

end Impl
