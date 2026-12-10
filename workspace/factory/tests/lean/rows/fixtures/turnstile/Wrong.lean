import Impl
/-! Wrong: mistakes a developer would really make. -/
set_option autoImplicit false

namespace Wrong
open Spec

/-- Wrong version: holds the arm unlocked whatever arrives. -/
def neverLocks : Handler where
  State := Unit
  init := ()
  step := fun _ _ => ((), .unlocked)

end Wrong
