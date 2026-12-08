import Factory
import Impl
/-!
Model: a small world around the implementation's own `step`, as a machine the search tool explores.
The machine calls `Impl.handlerWithout`, so the code the proofs are about is the code the answers are about.
-/
set_option autoImplicit false

namespace Model

/-- What can happen in the world, one event at a time. -/
inductive Event where
  | press   -- the button is pressed and its press arrives; the wire may repeat it
  | noise   -- something that is not a press arrives
  | forged  -- a press arrives although nobody pressed the button
deriving DecidableEq

/-- The implementation's memory, and what an observer has seen so far. -/
structure State where
  memory : Bool
  rings : Nat
  arrived : Bool
  pressed : Bool
deriving DecidableEq

/-- Hands one call to the implementation with the rules in `off` removed. Rings are counted up to two. -/
def deliver (off : List Impl.Rule) (s : State) (c : Spec.Call) : State :=
  let answer := (Impl.handlerWithout off).step s.memory c
  { s with
    memory := answer.1,
    rings := if answer.2 = Spec.Response.ring ∧ s.rings < 2 then s.rings + 1 else s.rings,
    arrived := s.arrived || c == Spec.Call.press }

/-- One event. `genuine` is the wire's promise that a press arrives only if the button was really
pressed: while it holds, a forged press cannot happen, and the event leaves everything as it is. -/
def step (off : List Impl.Rule) (genuine : Bool) (s : State) : Event → State
  | .press => deliver off { s with pressed := true } Spec.Call.press
  | .noise => deliver off s Spec.Call.noise
  | .forged => if genuine = true then s else deliver off s Spec.Call.press

def start : State := { memory := false, rings := 0, arrived := false, pressed := false }

def events : List Event := [Event.press, Event.noise, Event.forged]

/-- Every rule on, every promise of the world kept. -/
def machine : Factory.Machine State Event :=
  { init := start, step := step [] true, events := events }

def without_dedupe : Factory.Machine State Event :=
  { init := start, step := step [Impl.Rule.dedupe] true, events := events }

def without_pressOnly : Factory.Machine State Event :=
  { init := start, step := step [Impl.Rule.pressOnly] true, events := events }

def without_genuine : Factory.Machine State Event :=
  { init := start, step := step [] false, events := events }

/-- Can the bell ring twice? -/
abbrev Q1 (s : State) : Prop := s.rings ≥ 2

/-- Can the bell ring before a press has arrived? No question here asks about the button itself, so
the promise `genuine` holds up no answer. That is left in on purpose: the report lists it as a
finding for the person. -/
abbrev Q2 (s : State) : Prop := s.rings ≥ 1 ∧ s.arrived = false

end Model
