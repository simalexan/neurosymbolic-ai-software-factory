import Factory

namespace Model

inductive Event where
  | right
  | up
deriving DecidableEq

structure State where
  x : Nat
  y : Nat
deriving DecidableEq

def wrap (n : Nat) : Nat := if n + 1 < 70 then n + 1 else 0

def step (s : State) : Event → State
  | .right => { s with x := wrap s.x }
  | .up => { s with y := wrap s.y }

def machine : Factory.Machine State Event :=
  { init := { x := 0, y := 0 }, step := step, events := [Event.right, Event.up] }

/-- Can the marker leave the grid? -/
abbrev Q1 (s : State) : Prop := s.x ≥ 70 ∨ s.y ≥ 70

end Model
