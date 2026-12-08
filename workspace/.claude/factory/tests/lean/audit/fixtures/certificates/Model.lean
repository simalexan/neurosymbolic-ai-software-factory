import Factory.Machine
/-! Model: the bell as a machine the search tool explores, with one switch and two questions. -/

namespace Model

/-- How often the bell has rung, capped at two so that "rang twice" is a property of a state. -/
inductive Rings where
  | none
  | once
  | twice
  deriving DecidableEq, Repr

structure State where
  rung : Bool
  rings : Rings
  deriving DecidableEq, Repr

inductive Event where
  | press
  | noise
  deriving DecidableEq, Repr

def bump : Rings → Rings
  | .none => .once
  | .once => .twice
  | .twice => .twice

/-- One step; `dedupe` says whether the dedupe rule is on. -/
def step (dedupe : Bool) (s : State) : Event → State
  | .press => if dedupe && s.rung then s else { rung := true, rings := bump s.rings }
  | .noise => s

/-- The machine with every rule in place. -/
def machine : Factory.Machine State Event where
  init := { rung := false, rings := .none }
  step := step true
  events := [.press, .noise]

/-- The machine with the dedupe rule removed. -/
def without_dedupe : Factory.Machine State Event where
  init := { rung := false, rings := .none }
  step := step false
  events := [.press, .noise]

/-- Can the bell ring twice? -/
abbrev Q1 (s : State) : Prop := s.rings = .twice

/-- Can the bell ring at all? -/
abbrev Q2 (s : State) : Prop := s.rings = .once

end Model
