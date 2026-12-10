/-!
Test input for the comment grammar: every place a keyword line may sit. Not a template.
-/
namespace Spec

/-- Bound: Only two kinds of event exist in the model. -/
inductive Event where
  | paid
  | refunded
  deriving DecidableEq

namespace Limits

/-- Bound: At most four events are delivered. -/
def maxEvents : Nat := 4

end Limits

/-- What the outside world may deliver, one constructor per freedom. -/
inductive Arrives : List Event → Prop where
  /-- Assumption: nothing may arrive at all. -/
  | none : Arrives []
  /-- Assumption: any event may arrive again after any history. -/
  | again (e : Event) (es : List Event) : Arrives es → Arrives (e :: es)

inductive Fails : Event → Prop where
/-- Assumption: a refund can fail. -/
| refund : Fails .refunded

/-- Assumption: the signature check accepts only genuine events. -/
def SignatureSound (genuine : Event → Bool) : Prop :=
  ∀ e, genuine e = true → e = .paid ∨ e = .refunded

structure Handler where
  State : Type
  init : State
  step : State → Event → State

section Histories

structure World where
  events : List Event
  /-- Bound: The history is no longer than the limit. -/
  short : events.length ≤ Limits.maxEvents
  /-- Assumption: the history is one the world can produce. -/
  arrives (_ : Unit) : Arrives events

end Histories

/-- Goal 1: The same history always leads to the same memory. -/
def Goal1 (h : Handler) : Prop :=
  ∀ w : World, w.events.foldl h.step h.init = w.events.foldl h.step h.init

def Goals (h : Handler) : Prop :=
  Goal1 h

end Spec
