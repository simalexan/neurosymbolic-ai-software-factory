/-!
Spec whose `Goals` is NOT the conjunction the manifest names: the goals are in another order.
What must be true of any implementation, in the shape the kit's brief fixes.
-/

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

/-- Any implementation: a memory, its value at the start, what one call does, and one view of the memory. -/
structure Handler where
  State : Type
  init : State
  /-- Assumption: One call reads and writes the memory in a single step. -/
  step : State → Call → State × Response
  /-- The view the sub-goals look at: has the bell rung already? -/
  rung : State → Bool

/-- How often the bell rings when `calls` arrive one after another, starting from memory `s`. -/
def Handler.ringsFrom (h : Handler) (s : h.State) : List Call → Nat
  | [] => 0
  | c :: cs => (if (h.step s c).2 = .ring then 1 else 0) + h.ringsFrom (h.step s c).1 cs

/-- How often the bell rings when `calls` arrive from the start. -/
def Handler.rings (h : Handler) (calls : List Call) : Nat :=
  h.ringsFrom h.init calls

/-- One history of the outside world. -/
structure World where
  /-- Assumption: The wire delivers calls in any order and any number of times. -/
  calls : List Call
  /-- Whether the button was really pressed. -/
  pressed : Bool
  /-- Assumption: A press arrives only if the button was really pressed. -/
  genuine : Call.press ∈ calls → pressed = true

/-- Goal 1: The bell rings at most once, however many times the press arrives. -/
def Goal1 (h : Handler) : Prop :=
  ∀ w : World, h.rings w.calls ≤ 1

/-- Goal 2: The bell never rings if the button was never pressed. -/
def Goal2 (h : Handler) : Prop :=
  ∀ w : World, w.pressed = false → h.rings w.calls = 0

/-- Every feature goal, but not in the order the manifest gives them. -/
def Goals (h : Handler) : Prop :=
  Goal2 h ∧ Goal1 h

/-- Sub-goal 1: At the start the bell has not rung. -/
def Sub1 (h : Handler) : Prop :=
  h.rung h.init = false

/-- Sub-goal 2: A call rings the bell only if it is a press and the bell has not rung, and then the bell has rung. -/
def Sub2 (h : Handler) : Prop :=
  ∀ s c, (h.step s c).2 = .ring → c = .press ∧ h.rung s = false ∧ h.rung (h.step s c).1 = true

/-- Sub-goal 3: Once the bell has rung it stays rung. -/
def Sub3 (h : Handler) : Prop :=
  ∀ s c, h.rung s = true → h.rung (h.step s c).1 = true

/-- Every sub-goal. -/
def SubGoals (h : Handler) : Prop :=
  Sub1 h ∧ Sub2 h ∧ Sub3 h

/-- The bridge statement: the sub-goals together imply the goals, for any implementation. -/
def Bridge : Prop :=
  ∀ h : Handler, SubGoals h → Goals h

end Spec
