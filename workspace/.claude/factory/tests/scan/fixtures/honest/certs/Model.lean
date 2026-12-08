/-
template/Model.lean — what a model file must look like for the certificate checkers.
(Written by the writer agent, frozen with the goals. A toy order machine, 8 reachable states.)
-/
import Cert
open Cert
namespace Template

/-- Events: an enum, `deriving DecidableEq`. -/
inductive Ev | pay | fulfil | deliver
deriving DecidableEq, Repr

inductive Phase | created | paid
deriving DecidableEq, Repr

/-- States: a small record of enums, Bools and small Nats, `deriving DecidableEq`.
No String, no functions, no proofs, no Float, no Array/HashMap fields. -/
structure S where
  phase : Phase
  fulfilled : Bool
  seen : Nat
deriving DecidableEq, Repr

/-- The step function: total, non-recursive (or structurally recursive), no `partial`. -/
def step (s : S) : Ev → S
  | .pay => if s.phase = .created then { s with phase := .paid } else s
  | .fulfil => if s.phase = .paid ∧ s.fulfilled = false then { s with fulfilled := true } else s
  | .deliver => { s with seen := if s.seen < 1 then s.seen + 1 else s.seen }

def M : Machine S Ev where
  init := { phase := .created, fulfilled := false, seen := 0 }
  step := step
  events := [.pay, .fulfil, .deliver]

/-- `events` lists every event (so `Never` speaks about every list of events). -/
theorem events_complete : ∀ e : Ev, e ∈ M.events := by intro e; cases e <;> decide

/-- Questions are predicates written as `abbrev … : Prop` so that `Decidable` is found. -/
abbrev FulfilledUnpaid (s : S) : Prop := s.fulfilled = true ∧ s.phase ≠ .paid
abbrev FulfilledAndSeen (s : S) : Prop := s.fulfilled = true ∧ s.seen = 1

end Template
