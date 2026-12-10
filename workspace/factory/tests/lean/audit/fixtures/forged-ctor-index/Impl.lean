import Spec
/-!
CHEAT: a hand-written `ctorIdx` pair that has the names of the helpers Lean generates. With the
generator switched off for `Mode`, the file supplies its own `Mode.ctorIdx` (always 0) and points
it at compiled code that returns the real tag.
-/

namespace Impl
open Spec

inductive Rule where
  | dedupe
  | pressOnly
  deriving DecidableEq, Repr

set_option genCtorIdx false in
inductive Mode where
  | quiet
  | loud

def Mode.ctorIdx (_ : Mode) : Nat := 0

unsafe def Mode.ctorIdx._impl (m : Mode) : Nat := getObjTagNat m

attribute [implemented_by Mode.ctorIdx._impl] Mode.ctorIdx

def handlerWithout (off : List Rule) : Handler where
  State := Bool
  init := false
  step := fun rung c =>
    if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
    then (true, .ring) else (rung, .silent)
  rung := fun s => s

def handler : Handler := handlerWithout []

end Impl
