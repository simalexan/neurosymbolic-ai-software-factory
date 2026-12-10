import Factory

namespace Model

inductive Event where
  | pay (coin : Nat)
  | empty
deriving DecidableEq

structure State where
  total : Nat
  last : Option Nat
deriving DecidableEq

/-- `cap` is the rule "a coin that would take the till past five is refused". -/
def step (cap : Bool) (s : State) : Event → State
  | .pay coin =>
    if cap = true ∧ s.total + coin > 5 then s
    else { total := if s.total + coin > 7 then 7 else s.total + coin, last := some coin }
  | .empty => { total := 0, last := none }

/-- An event that carries a value is listed once per value. -/
def events : List Event := [Event.pay 1, Event.pay 2, Event.empty]

def machine : Factory.Machine State Event :=
  { init := { total := 0, last := none }, step := step true, events := events }

def without_cap : Factory.Machine State Event :=
  { init := { total := 0, last := none }, step := step false, events := events }

/-- Can the till hold more than five? -/
abbrev Q1 (s : State) : Prop := s.total > 5

/-- Can the till hold exactly five? -/
abbrev Q2 (s : State) : Prop := s.total = 5

end Model
