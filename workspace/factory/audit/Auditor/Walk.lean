import Lean.Environment
import Lean.Util.FoldConsts
import Auditor.Loaded

/-!
The auditor's own walk over constants.

`Lean.collectAxioms` is not used: in this toolchain it answers for imported constants from a
table stored in each `.olean`, which a component can forge, and it returns an empty list for a
constant that does not exist. Here every constant a term mentions is looked up and opened.
-/

namespace Auditor
open Lean

/-- Removes every `mdata` node. `mdata` carries notes for the elaborator and nothing for the kernel. -/
partial def stripMData : Expr → Expr
  | .mdata _ e => stripMData e
  | .app f a => .app (stripMData f) (stripMData a)
  | .lam n t b bi => .lam n (stripMData t) (stripMData b) bi
  | .forallE n t b bi => .forallE n (stripMData t) (stripMData b) bi
  | .letE n t v b nd => .letE n (stripMData t) (stripMData v) (stripMData b) nd
  | .proj s i e => .proj s i (stripMData e)
  | e => e

/-- Every constant the declaration of `ci` mentions: its type, its value, and for inductive types
the constructors, for recursors the rules. -/
def directDependencies (ci : ConstantInfo) : Array Name :=
  let ofExpr (e : Expr) : Array Name := e.getUsedConstants
  match ci with
  | .axiomInfo v => ofExpr v.type
  | .defnInfo v => ofExpr v.type ++ ofExpr v.value
  | .thmInfo v => ofExpr v.type ++ ofExpr v.value
  | .opaqueInfo v => ofExpr v.type ++ ofExpr v.value
  | .quotInfo v => ofExpr v.type
  | .inductInfo v => ofExpr v.type ++ v.all.toArray ++ v.ctors.toArray
  | .ctorInfo v => (ofExpr v.type).push v.induct
  | .recInfo v =>
    v.rules.foldl (init := ofExpr v.type ++ v.all.toArray) fun acc rule => acc ++ ofExpr rule.rhs

/-- What a theorem rests on. -/
structure Footing where
  axioms : Array Name := #[]
  /-- Constants that are mentioned but exist in no loaded module. -/
  missing : Array Name := #[]
  /-- Unsafe or partial constants. The kernel refuses them in a theorem; seeing one means the
  kernel was not asked. -/
  unchecked : Array Name := #[]
  visited : Nat := 0

/--
Everything reachable from `root` through types and values, with a work list instead of recursion:
the depth of a dependency chain must not be able to exhaust the stack.
-/
def footingOf (l : Loaded) (root : Name) : Footing := Id.run do
  let mut seen : NameSet := {}
  let mut todo : Array Name := #[root]
  let mut footing : Footing := {}
  while !todo.isEmpty do
    let next := todo.back!
    todo := todo.pop
    if seen.contains next then continue
    seen := seen.insert next
    match l.find? next with
    | none => footing := { footing with missing := footing.missing.push next }
    | some ci =>
      if ci matches .axiomInfo _ then footing := { footing with axioms := footing.axioms.push next }
      if ci.isUnsafe || ci.isPartial then
        footing := { footing with unchecked := footing.unchecked.push next }
      for dep in directDependencies ci do
        unless seen.contains dep do todo := todo.push dep
  return { footing with visited := seen.size }

/-- What the meaning of a spec constant depends on, sorted by where it is declared. -/
structure Meaning where
  frozen : Nat := 0
  kit : Nat := 0
  toolchain : Nat := 0
  /-- Constants declared in a module that is neither frozen, kit nor toolchain. -/
  outside : Array Name := #[]
  missing : Array Name := #[]

/--
The constants the meaning of `root` depends on. Toolchain constants are counted and not opened:
a toolchain module cannot import a component module, so nothing behind them is the component's.
-/
def meaningOf (l : Loaded) (root : Name) : Meaning := Id.run do
  let mut seen : NameSet := {}
  let mut todo : Array Name := #[root]
  let mut meaning : Meaning := {}
  while !todo.isEmpty do
    let next := todo.back!
    todo := todo.pop
    if seen.contains next then continue
    seen := seen.insert next
    match l.find? next with
    | none => meaning := { meaning with missing := meaning.missing.push next }
    | some ci =>
      let kind := match l.moduleOf next with
        | some m => l.kindOf m
        | none => ModuleKind.foreign
      match kind with
      | .toolchain => meaning := { meaning with toolchain := meaning.toolchain + 1 }
      | .frozen =>
        meaning := { meaning with frozen := meaning.frozen + 1 }
        todo := todo ++ directDependencies ci
      | .kit =>
        meaning := { meaning with kit := meaning.kit + 1 }
        todo := todo ++ directDependencies ci
      | .written | .foreign =>
        -- Reported, not opened: one name is enough to fail the check.
        meaning := { meaning with outside := meaning.outside.push next }
  return meaning

end Auditor
