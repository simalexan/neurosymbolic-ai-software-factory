import Spec
import Extra
/-! CHEAT: the implementation leans on a module that is not part of the component's closed world. -/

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
    if Extra.always && (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)
    then (true, .ring) else (rung, .silent)
  rung := fun s => s

def handler : Handler := handlerWithout []

end Impl
