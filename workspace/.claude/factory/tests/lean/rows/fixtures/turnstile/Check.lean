import Spec
import Factory
/-! Check: each goal decided one history at a time, tied to the goals by `Check.goal1` and
`Check.goal2`. Goal 1 is decided in the worst world for the calls: every coin reported is every
coin paid, and a person goes through at every push that finds the arm unlocked. A test fixture of
the rows (tests/lean/rows/): the second shape of goal, where the world holds data the calls do not
show and a goal is about positions in the history. -/
set_option autoImplicit false

namespace Check
open Spec

/-- A world as data: only the reports. What the reports leave open is taken at its worst. -/
structure World where
  calls : List Call
  deriving DecidableEq, Repr

/-- Every list of reports is possible. -/
def allowed (_ : World) : Bool := true

/-- Goal 1 on one history, in the worst world for it. -/
def ok1 (w : World) (rs : List Response) : Bool :=
  decide (through Response.locked w.calls rs (w.calls.map fun _ => true) ≤ w.calls.count Call.coin)

/-- Goal 2 on one history. -/
def ok2 (w : World) (rs : List Response) : Bool :=
  letsThrough Response.locked 0 w.calls rs

theorem answersFrom_eq (h : Handler) :
    ∀ (s : h.State) (cs : List Call), h.answersFrom s cs = Factory.answers h.step s cs := by
  intro s cs
  induction cs generalizing s with
  | nil => rfl
  | cons c cs ih => simp [Handler.answersFrom, Factory.answers, ih]

/-- Fewer people going through never lets more through. -/
theorem through_le_all :
    ∀ (arm : Response) (cs : List Call) (rs : List Response) (gs : List Bool),
      through arm cs rs gs ≤ through arm cs rs (cs.map fun _ => true) := by
  intro arm cs
  induction cs generalizing arm with
  | nil => intro rs gs; cases rs <;> cases gs <;> simp [through]
  | cons c cs ih =>
    intro rs gs
    cases rs with
    | nil => cases gs <;> simp [through]
    | cons r rs =>
      cases gs with
      | nil => simp [through]
      | cons g gs =>
        have := ih r rs gs
        simp only [through, List.map_cons]
        by_cases hc : c = Call.push ∧ arm = Response.unlocked
        · cases g <;> simp [hc] <;> omega
        · have hc' : ¬ (c = Call.push ∧ arm = Response.unlocked ∧ g = true) := fun h => hc ⟨h.1, h.2.1⟩
          simp only [hc', ite_false]
          omega

theorem goal1 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response
    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed
    Check.ok1 Spec.Goal1 := by
  intro h
  constructor
  · intro g w _
    have := g ⟨w.calls, w.calls.count Call.coin, Nat.le_refl _, w.calls.map fun _ => true⟩
    simp only [answersFrom_eq] at this
    simpa [ok1] using this
  · intro k sw
    have hk := k ⟨sw.calls⟩ rfl
    simp only [ok1, decide_eq_true_eq] at hk
    rw [answersFrom_eq]
    have := through_le_all Response.locked sw.calls (Factory.answers h.step h.init sw.calls) sw.went
    have := sw.honest
    omega

theorem goal2 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response
    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed
    Check.ok2 Spec.Goal2 := by
  intro h
  constructor
  · intro g w _
    have := g ⟨w.calls, w.calls.count Call.coin, Nat.le_refl _, []⟩
    simp only [answersFrom_eq] at this
    exact this
  · intro k sw
    have hk := k ⟨sw.calls⟩ rfl
    rw [answersFrom_eq]
    exact hk

/-- Every call, for the tools that list histories. -/
def allCalls : List Call := [.coin, .push]

/-- Every answer, for the tools that list behaviours. -/
def allResponses : List Response := [.unlocked, .locked]

theorem allResponses_complete : ∀ r : Response, r ∈ allResponses := by
  intro r
  cases r <;> decide

/-- Every world of at most `n` calls. -/
def worlds (n : Nat) : List World :=
  (Factory.listsUpTo allCalls n).map fun cs => ⟨cs⟩

theorem worlds_complete : ∀ (n : Nat) (w : World), w.calls.length ≤ n → w ∈ worlds n := by
  intro n w hlen
  have hm := Factory.mem_listsUpTo allCalls n w.calls (fun c _ => by cases c <;> decide) hlen
  simp only [worlds, List.mem_map]
  exact ⟨w.calls, hm, rfl⟩

/-- An implementation from a table, for the witnesses of allowed rows. -/
def machine (step : Nat → Call → Nat × Response) : Handler where
  State := Nat
  init := 0
  step := step

end Check
