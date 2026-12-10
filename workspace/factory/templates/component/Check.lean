import Spec
import Factory
/-! Check: each goal decided one history at a time. Placeholder component (a bell, a button and a
wire that repeats itself): replace every declaration and keep the names. Tied to the frozen goals by
the theorems `Check.goal<N>`, whose statements the gate builds from names; imports `Spec` and the
kit only. The rows tool and the probe run the checks; the gate proves every row of behaviour the
person answered from them. A goal that does not fit this form gets no `ok<N>` and no `goal<N>`. -/
set_option autoImplicit false

namespace Check
open Spec

/-- A world as data: the calls, and whether the button was really pressed. -/
structure World where
  calls : List Call
  pressed : Bool
  deriving DecidableEq, Repr

/-- The worlds the assumptions admit: a press arrives only if the button was really pressed. -/
def allowed (w : World) : Bool :=
  !(w.calls.contains .press) || w.pressed

/-- How many of the answers ring. -/
def ringCount : List Response → Nat
  | [] => 0
  | r :: rs => (if r = .ring then 1 else 0) + ringCount rs

/-- Goal 1 on one history. -/
def ok1 (w : World) (rs : List Response) : Bool :=
  !(w.calls.contains .press) || ringCount rs == 1

/-- Goal 2 on one history. -/
def ok2 (w : World) (rs : List Response) : Bool :=
  w.pressed || ringCount rs == 0

theorem ringsFrom_eq (h : Handler) :
    ∀ (s : h.State) (cs : List Call), h.ringsFrom s cs = ringCount (Factory.answers h.step s cs) := by
  intro s cs
  induction cs generalizing s with
  | nil => rfl
  | cons c cs ih => simp [Handler.ringsFrom, Factory.answers, ringCount, ih]

theorem goal1 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response
    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed
    Check.ok1 Spec.Goal1 := by
  intro h
  constructor
  · intro g w ha
    by_cases hp : Call.press ∈ w.calls
    · have hpr : w.pressed = true := by simpa [allowed, hp] using ha
      have := g ⟨w.calls, w.pressed, fun _ => hpr⟩ hp
      simp [ok1, Handler.rings, ringsFrom_eq] at this ⊢
      simp [this]
    · simp [ok1, hp]
  · intro k sw hp
    have hk := k ⟨sw.calls, sw.pressed⟩ (by simp [allowed, sw.genuine hp])
    simp [ok1, hp] at hk
    simp [Handler.rings, ringsFrom_eq, hk]

theorem goal2 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response
    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed
    Check.ok2 Spec.Goal2 := by
  intro h
  constructor
  · intro g w ha
    cases hpr : w.pressed with
    | true => simp [ok2, hpr]
    | false =>
      have noPress : Call.press ∉ w.calls := by
        intro hp
        simp [allowed, hp, hpr] at ha
      have := g ⟨w.calls, false, fun hp => absurd hp noPress⟩ rfl
      simp [ok2, hpr, Handler.rings, ringsFrom_eq] at this ⊢
      exact this
  · intro k sw hp
    have hk := k ⟨sw.calls, sw.pressed⟩ (by
      by_cases hc : Call.press ∈ sw.calls
      · simp [allowed, sw.genuine hc]
      · simp [allowed, hc])
    simp [ok2, hp] at hk
    simp [Handler.rings, ringsFrom_eq, hk]

/-- Every call, for the tools that list histories. -/
def allCalls : List Call := [.press, .noise]

/-- Every answer, for the tools that list behaviours. -/
def allResponses : List Response := [.ring, .silent]

theorem allResponses_complete : ∀ r : Response, r ∈ allResponses := by
  intro r
  cases r <;> decide

/-- Every world of at most `n` calls. -/
def worlds (n : Nat) : List World :=
  (Factory.listsUpTo allCalls n).flatMap fun cs => [⟨cs, false⟩, ⟨cs, true⟩]

theorem worlds_complete : ∀ (n : Nat) (w : World), w.calls.length ≤ n → w ∈ worlds n := by
  intro n w hlen
  have hm := Factory.mem_listsUpTo allCalls n w.calls (fun c _ => by cases c <;> decide) hlen
  simp only [worlds, List.mem_flatMap]
  refine ⟨w.calls, hm, ?_⟩
  cases w with
  | mk cs p => cases p <;> simp

/-- An implementation from a table, for the witnesses of allowed rows. -/
def machine (step : Nat → Call → Nat × Response) : Handler where
  State := Nat
  init := 0
  step := step
  rung := fun _ => false

end Check
