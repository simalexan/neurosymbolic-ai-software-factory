import Spec
/-! Bridge: the sub-goals together imply the feature goals, for every implementation. Mentions no implementation. -/
set_option autoImplicit false

namespace Bridge
open Spec

/-- From any memory, the bell rings at most once more, and not at all if it has rung. -/
theorem ringsFrom_le (h : Handler) (h2 : Sub2 h) (h3 : Sub3 h) :
    ∀ (cs : List Call) (s : h.State), h.ringsFrom s cs ≤ if h.rung s = true then 0 else 1 := by
  intro cs
  induction cs with
  | nil => intro s; simp [Handler.ringsFrom]
  | cons c cs ih =>
    intro s
    have ih' := ih (h.step s c).1
    simp only [Handler.ringsFrom]
    by_cases hr : (h.step s c).2 = .ring
    · obtain ⟨_, hs, hs'⟩ := h2 s c hr
      simp [hr, hs, hs'] at ih' ⊢
      omega
    · by_cases hs : h.rung s = true
      · have hs' := h3 s c hs
        simp [hr, hs, hs'] at ih' ⊢
        exact ih'
      · simp [hr, hs]
        split at ih' <;> omega

/-- Without a press, the bell never rings. -/
theorem ringsFrom_eq_zero (h : Handler) (h2 : Sub2 h) :
    ∀ (cs : List Call) (s : h.State), Call.press ∉ cs → h.ringsFrom s cs = 0 := by
  intro cs
  induction cs with
  | nil => intro s _; rfl
  | cons c cs ih =>
    intro s hmem
    have hc : c ≠ .press := fun e => hmem (e ▸ List.mem_cons_self)
    have hcs : Call.press ∉ cs := fun m => hmem (List.mem_cons_of_mem _ m)
    have hr : ¬ (h.step s c).2 = .ring := fun r => hc (h2 s c r).1
    simp [Handler.ringsFrom, hr, ih _ hcs]

theorem goal1_of_subGoals (h : Handler) (sub : SubGoals h) : Goal1 h := by
  intro w
  have start : h.rung h.init = false := sub.1
  have := ringsFrom_le h sub.2.1 sub.2.2 w.calls h.init
  simpa [Handler.rings, start] using this

theorem goal2_of_subGoals (h : Handler) (sub : SubGoals h) : Goal2 h := by
  intro w hp
  apply ringsFrom_eq_zero h sub.2.1
  intro hmem
  have := w.genuine hmem
  simp [hp] at this

/-- The bridge: any implementation that meets every sub-goal meets every feature goal. -/
theorem holds : Spec.Bridge :=
  fun h sub => ⟨goal1_of_subGoals h sub, goal2_of_subGoals h sub⟩

end Bridge
