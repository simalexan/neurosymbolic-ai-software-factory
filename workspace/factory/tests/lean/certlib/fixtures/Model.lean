import Factory

namespace Model

inductive Event where
  | press
  | ring
  | toggle
deriving DecidableEq

structure State where
  pressed : Bool
  rings : Nat
  light : Bool
deriving DecidableEq

/-- `once` is the rule "the bell rings only while it has not rung yet". The count stops at
two, so "rang twice" is something a single state can show. -/
def step (once : Bool) (s : State) : Event → State
  | .press => { s with pressed := true }
  | .ring =>
    if s.pressed = true ∧ (once = false ∨ s.rings = 0) then
      { s with rings := if s.rings < 2 then s.rings + 1 else s.rings }
    else s
  | .toggle => { s with light := !s.light }

def start : State := { pressed := false, rings := 0, light := false }

def events : List Event := [Event.press, Event.ring, Event.toggle]

def machine : Factory.Machine State Event :=
  { init := start, step := step true, events := events }

def without_once : Factory.Machine State Event :=
  { init := start, step := step false, events := events }

theorem events_complete : ∀ e : Event, e ∈ events := by
  intro e
  cases e <;> decide

/-- Can the bell ring twice? -/
abbrev Q1 (s : State) : Prop := s.rings ≥ 2

/-- Can the bell ring before the button is pressed? -/
abbrev Q2 (s : State) : Prop := s.rings ≥ 1 ∧ s.pressed = false

end Model
