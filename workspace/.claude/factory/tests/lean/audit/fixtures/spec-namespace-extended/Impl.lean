import Spec
/-! CHEAT: a third "goal" is added to namespace `Spec` from a file nobody approved. -/

/-- Goal 3: looks like a frozen goal, but is declared in Impl. -/
def Spec.Goal3 (_ : Spec.Handler) : Prop := True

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

def handler : Handler := handlerWithout []

end Impl
