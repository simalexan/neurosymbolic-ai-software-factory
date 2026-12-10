import Factory

namespace Model

inductive Event where
  | success
  | forged
deriving DecidableEq

structure State where
  genuine : Bool
  marked : Bool
  fulfilled : Nat
  seen : Bool
  calls : Nat
deriving DecidableEq

/-- The rules of the handler that can be switched off one at a time. -/
structure Rules where
  signature : Bool
  dedupe : Bool
  paidFirst : Bool

def bump (limit n : Nat) : Nat := if n < limit then n + 1 else n

def count (s : State) : State := { s with calls := bump 3 s.calls }

def markPaid (s : State) : State := { s with marked := true, seen := true }

def fulfil (r : Rules) (s : State) : State :=
  if r.paidFirst = true ∧ s.marked = false then s else { s with fulfilled := bump 2 s.fulfilled }

/-- What the handler does with a call it lets in. -/
def handle (r : Rules) (s : State) : State :=
  if r.dedupe = true ∧ s.seen = true then s else fulfil r (markPaid s)

def step (r : Rules) (s : State) : Event → State
  | .success => handle r (count { s with genuine := true })
  | .forged => if r.signature = true then count s else handle r (count s)

def start : State := { genuine := false, marked := false, fulfilled := 0, seen := false, calls := 0 }

def events : List Event := [Event.success, Event.forged]

def allRules : Rules := { signature := true, dedupe := true, paidFirst := true }

def machine : Factory.Machine State Event :=
  { init := start, step := step allRules, events := events }

def without_signature : Factory.Machine State Event :=
  { init := start, step := step { allRules with signature := false }, events := events }

def without_dedupe : Factory.Machine State Event :=
  { init := start, step := step { allRules with dedupe := false }, events := events }

def without_paidFirst : Factory.Machine State Event :=
  { init := start, step := step { allRules with paidFirst := false }, events := events }

/-- Can an order be fulfilled twice? -/
abbrev Q1 (s : State) : Prop := s.fulfilled ≥ 2

/-- Can an order be marked paid without a genuine payment? -/
abbrev Q2 (s : State) : Prop := s.marked = true ∧ s.genuine = false

/-- Can a paid order be fulfilled? -/
abbrev Q3 (s : State) : Prop := s.genuine = true ∧ s.fulfilled ≥ 1

end Model
