import Spec
/-! The implementation of this fixture is WRONG: it has no dedupe rule, so two presses ring twice. -/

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

/-- Not what the honest fixture ships: the dedupe rule is off. -/
def handler : Handler := handlerWithout [.dedupe]

end Impl
