/-
Ways to write a bad-state predicate so that Lean finds it decidable, each run through the
kernel on the six states of Certs/Q1_all.lean. `= true` means no listed state is bad.
-/
import Factory
import Model
import Certs.Q1_all

namespace Shapes

abbrev AndNot (s : Model.State) : Prop := s.rings ≥ 1 ∧ ¬ s.pressed = true

theorem andNot : Factory.checkNoneBad AndNot Certs.Q1_all.cert = true := by decide +kernel

abbrev OrLess (s : Model.State) : Prop := s.rings > 5 ∨ s.rings + 1 < 1 ∨ s.light ≠ s.light

theorem orLess : Factory.checkNoneBad OrLess Certs.Q1_all.cert = true := by decide +kernel

abbrev Implies (s : Model.State) : Prop := s.pressed = false → s.rings = 0

theorem implies : Factory.checkNoneBad Implies Certs.Q1_all.cert = false := by decide +kernel

abbrev Iff (s : Model.State) : Prop := s.rings = 2 ↔ s.pressed = true

theorem iff : Factory.checkNoneBad Iff Certs.Q1_all.cert = false := by decide +kernel

abbrev SomeOf (s : Model.State) : Prop := ∃ n ∈ [2, 3, 4], s.rings = n

theorem someOf : Factory.checkNoneBad SomeOf Certs.Q1_all.cert = true := by decide +kernel

abbrev AllOf (s : Model.State) : Prop := ∀ n ∈ [0, 1], s.rings ≠ n

theorem allOf : Factory.checkNoneBad AllOf Certs.Q1_all.cert = true := by decide +kernel

abbrev IfThenElse (s : Model.State) : Prop := if s.pressed = true then s.rings ≥ 2 else False

theorem ifThenElse : Factory.checkNoneBad IfThenElse Certs.Q1_all.cert = true := by decide +kernel

abbrev WholeState (s : Model.State) : Prop := s = { pressed := false, rings := 1, light := true }

theorem wholeState : Factory.checkNoneBad WholeState Certs.Q1_all.cert = true := by decide +kernel

abbrev Either (s : Model.State) : Prop := Model.Q1 s ∨ Model.Q2 s

theorem either : Factory.checkNoneBad Either Certs.Q1_all.cert = true := by decide +kernel

abbrev Lambda : Model.State → Prop := fun s => s.rings ≥ 2

theorem lambda : Factory.checkNoneBad Lambda Certs.Q1_all.cert = true := by decide +kernel

/-- A test written as a Bool function is decidable whatever is inside it, `match` included. -/
def rangTwice (s : Model.State) : Bool :=
  match s.rings with
  | 0 => false
  | 1 => false
  | _ => true

abbrev ByFunction (s : Model.State) : Prop := rangTwice s = true

theorem byFunction : Factory.checkNoneBad ByFunction Certs.Q1_all.cert = true := by decide +kernel

/-- A plain `def` is not unfolded by instance search. It needs its instance written out. -/
def Plain (s : Model.State) : Prop := s.rings ≥ 2

instance : DecidablePred Plain := fun s => inferInstanceAs (Decidable (s.rings ≥ 2))

theorem plain : Factory.checkNoneBad Plain Certs.Q1_all.cert = true := by decide +kernel

/-- The same predicates give the same answer through the full checker. -/
theorem lambda_never : Factory.Machine.Never Model.machine Lambda :=
  Factory.never_of_checkNever Model.machine Lambda Certs.Q1_all.cert (by decide +kernel)

/-- A state may be written as a constructor application instead of a structure instance. -/
theorem constructorForm :
    Factory.checkNoneBad Model.Q1
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk (Model.State.mk true 0 false) [0])
        Factory.Tree.leaf) = true := by decide +kernel

/-- State fields beyond enums, Bool and Nat. The kernel compares two such states with the
derived equality test, here around a cycle of six states. -/
structure Wide where
  count : Option Nat
  flags : List Bool
  slot : Fin 3
  balance : Int
  pair : Nat × Bool
  mark : Char
deriving DecidableEq

inductive Tick where
  | tick
deriving DecidableEq

def wide : Factory.Machine Wide Tick :=
  { init := { count := some 1, flags := [true, false], slot := 2, balance := -3, pair := (4, true), mark := 'x' },
    step := fun s _ => { s with slot := s.slot + 1, balance := -s.balance },
    events := [Tick.tick] }

abbrev WideBad (s : Wide) : Prop :=
  s.count = none ∨ s.flags = [] ∨ s.balance = 0 ∨ s.pair.1 > 4 ∨ s.mark = 'y'

noncomputable def wideCert : Factory.Tree (Factory.Row Wide) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { count := some 1, flags := [true, false], slot := 2, balance := 3, pair := (4, true), mark := 'x' } [4])
        Factory.Tree.leaf)
      (Factory.Row.mk { count := some 1, flags := [true, false], slot := 0, balance := 3, pair := (4, true), mark := 'x' } [2])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { count := some 1, flags := [true, false], slot := 1, balance := 3, pair := (4, true), mark := 'x' } [0])
        Factory.Tree.leaf))
    (Factory.Row.mk { count := some 1, flags := [true, false], slot := 2, balance := -3, pair := (4, true), mark := 'x' } [1])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { count := some 1, flags := [true, false], slot := 0, balance := -3, pair := (4, true), mark := 'x' } [5])
        Factory.Tree.leaf)
      (Factory.Row.mk { count := some 1, flags := [true, false], slot := 1, balance := -3, pair := (4, true), mark := 'x' } [3])
      Factory.Tree.leaf))

theorem wide_never : Factory.Machine.Never wide WideBad :=
  Factory.never_of_checkNever wide WideBad wideCert (by decide +kernel)

end Shapes
