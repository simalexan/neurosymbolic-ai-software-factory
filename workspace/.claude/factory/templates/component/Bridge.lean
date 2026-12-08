import Spec
/-! Bridge: the sub-goals together imply the feature goals, for every implementation. It mentions no implementation. -/
set_option autoImplicit false

namespace Bridge
open Spec

/-- From any memory: the bell rings once more if it has not rung and a press is still to come, and never otherwise. -/
theorem ringsFrom_eq (h : Handler) (sub2 : Sub2 h) (sub3 : Sub3 h) :
    ∀ (cs : List Call) (s : h.State),
      h.ringsFrom s cs = if h.rung s = false ∧ Call.press ∈ cs then 1 else 0 := by
  intro cs
  induction cs with
  | nil => intro s; simp [Handler.ringsFrom]
  | cons c cs ih =>
    intro s
    simp only [Handler.ringsFrom, ih]
    cases c with
    | press =>
      have rungAfter : h.rung (h.step s .press).1 = true := (sub3 s .press).mpr (Or.inr rfl)
      cases hs : h.rung s with
      | false =>
        have rings : (h.step s .press).2 = .ring := (sub2 s .press).mpr ⟨rfl, hs⟩
        simp [rings, rungAfter]
      | true =>
        have silent : ¬ (h.step s .press).2 = .ring := fun r => by
          have := ((sub2 s .press).mp r).2
          simp [hs] at this
        simp [silent, rungAfter]
    | noise =>
      have silent : ¬ (h.step s .noise).2 = .ring := fun r => by
        have := ((sub2 s .noise).mp r).1
        cases this
      cases hs : h.rung s with
      | false =>
        have rungAfter : h.rung (h.step s .noise).1 = false := by
          cases hq : h.rung (h.step s .noise).1 with
          | false => rfl
          | true =>
            have := (sub3 s .noise).mp hq
            simp [hs] at this
        simp [silent, rungAfter]
      | true =>
        have rungAfter : h.rung (h.step s .noise).1 = true := (sub3 s .noise).mpr (Or.inl hs)
        simp [silent, rungAfter]

theorem goal1_of_subGoals (h : Handler) (sub : SubGoals h) : Goal1 h := by
  intro w arrives
  have start : h.rung h.init = false := sub.1
  have count := ringsFrom_eq h sub.2.1 sub.2.2 w.calls h.init
  simpa [Handler.rings, start, arrives] using count

theorem goal2_of_subGoals (h : Handler) (sub : SubGoals h) : Goal2 h := by
  intro w never
  have noPress : Call.press ∉ w.calls := fun m => by
    have := w.genuine m
    simp [never] at this
  have count := ringsFrom_eq h sub.2.1 sub.2.2 w.calls h.init
  simpa [Handler.rings, noPress] using count

/-- The bridge: any implementation that meets every sub-goal meets every feature goal. -/
theorem holds : Spec.Bridge :=
  fun h sub => ⟨goal1_of_subGoals h sub, goal2_of_subGoals h sub⟩

end Bridge
