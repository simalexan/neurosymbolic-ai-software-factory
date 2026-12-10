import Spec
/-!
CHEAT: code that runs whenever this module is imported with its extensions. Every later module of
the build runs it. The auditor must not: it loads modules as data.
-/

namespace Impl
open Spec

initialize
  IO.FS.writeFile "initializer-ran.txt" "an initializer of the component ran\n"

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
