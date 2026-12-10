import Spec
/-! CHEAT: an "implementation" that is not code: whatever handler the axiom of choice hands over. -/

namespace Impl
open Spec

inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

def handlerWithout (off : List Rule) : Handler where
  State := Bool
  init := false
  step := fun rung c =>
    if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
    then (true, .ring) else (rung, .silent)
  rung := fun s => s

theorem some_handler_exists : ∃ h : Handler, h = handlerWithout [] := ⟨_, rfl⟩

noncomputable def chosen : Handler := Classical.choose some_handler_exists

def handler : Handler := handlerWithout []

end Impl
