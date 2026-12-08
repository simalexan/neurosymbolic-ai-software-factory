import Spec
/-! Impl: a bell that rings on the first press. -/
set_option autoImplicit false

namespace Impl
open Spec

def handler : Handler where
  State := Bool
  init := false
  step := fun rung c => if c == .press && !rung then (true, .ring) else (rung, .silent)

end Impl
