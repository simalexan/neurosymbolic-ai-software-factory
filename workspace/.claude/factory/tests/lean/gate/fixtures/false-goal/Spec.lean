/-!
Spec of a component whose second goal no implementation can meet: it asks for a ring even when
nothing arrives. The honest end of such a goal is a proof that it is false as written.
-/
set_option autoImplicit false

namespace Spec

/-- What can arrive on the wire in one call. -/
inductive Call where
  | press
  | noise
  deriving DecidableEq, Repr

/-- What the bell does in answer to one call. -/
inductive Response where
  | ring
  | silent
  deriving DecidableEq, Repr

/-- Any implementation: a memory, its value at the start, and what one call does. -/
structure Handler where
  State : Type
  init : State
  /-- Assumption: one call reads and writes the memory in a single step, and calls never overlap. -/
  step : State → Call → State × Response

/-- How often the bell rings when `calls` arrive one after another, starting from memory `s`. -/
def Handler.ringsFrom (h : Handler) (s : h.State) : List Call → Nat
  | [] => 0
  | c :: cs => (if (h.step s c).2 = .ring then 1 else 0) + h.ringsFrom (h.step s c).1 cs

/-- How often the bell rings when `calls` arrive from the start. -/
def Handler.rings (h : Handler) (calls : List Call) : Nat :=
  h.ringsFrom h.init calls

/-- Goal 1: The bell does not ring when nothing arrives. -/
def Goal1 (h : Handler) : Prop :=
  h.rings [] = 0

/-- Goal 2: The bell rings at least once, whatever arrives. -/
def Goal2 (h : Handler) : Prop :=
  ∀ calls : List Call, 1 ≤ h.rings calls

/-- Every feature goal. -/
def Goals (h : Handler) : Prop :=
  Goal1 h ∧ Goal2 h

end Spec
