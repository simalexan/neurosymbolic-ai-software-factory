/-
Factory.CheckSometimes: the checker for a "yes" answer and its soundness theorem.

The certificate is the tool's order of events, each paired with the state the tool says it
leads to. Lean replays it one step at a time with its own `M.step`: every event must be a
machine event, every listed state must be the one Lean computes, and the last state must be
bad. Listing the states keeps each kernel step small and makes a rejected trace easy to
read; they are checked, never believed.

Lean does not check that the trace is the shortest one. That stays the tool's claim.
-/
import Factory.Basic

set_option autoImplicit false

namespace Factory

variable {σ ε : Type}

/-- `a` occurs in the list. Own definition, so the kernel reduces plain structural
recursion and nothing depends on how core Lean implements list membership. -/
def elemB {α : Type} [DecidableEq α] (a : α) : List α → Bool
  | [] => false
  | b :: bs => cond (decide (a = b)) true (elemB a bs)

theorem mem_of_elemB {α : Type} [DecidableEq α] {a : α} {l : List α} :
    elemB a l = true → a ∈ l := by
  induction l with
  | nil => intro h; cases h
  | cons b bs ih =>
    intro h
    unfold elemB at h
    cases hd : decide (a = b) with
    | true => rw [of_decide_eq_true hd]; exact List.mem_cons_self ..
    | false => rw [hd] at h; exact List.mem_cons_of_mem _ (ih h)

/-- Replays `trace` from `s`. -/
def replay [DecidableEq σ] [DecidableEq ε] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] : σ → List (ε × σ) → Bool
  | s, [] => decide (bad s)
  | s, (e, t) :: rest =>
    cond (elemB e M.events) (cond (decide (M.step s e = t)) (replay M bad t rest) false) false

/-- The whole check for a "yes" answer: the replay starts at `M.init`. -/
def checkSometimes [DecidableEq σ] [DecidableEq ε] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] (trace : List (ε × σ)) : Bool :=
  replay M bad M.init trace

theorem replay_sound [DecidableEq σ] [DecidableEq ε] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] : ∀ (trace : List (ε × σ)) (s : σ), replay M bad s trace = true →
      (∀ e : ε, e ∈ trace.map Prod.fst → e ∈ M.events) ∧ bad (M.run s (trace.map Prod.fst)) := by
  intro trace
  induction trace with
  | nil =>
    intro s h
    exact ⟨fun e he => (nomatch he), of_decide_eq_true h⟩
  | cons p rest ih =>
    intro s h
    obtain ⟨e, t⟩ := p
    unfold replay at h
    cases hel : elemB e M.events with
    | false => rw [hel] at h; cases h
    | true =>
      rw [hel] at h
      cases hd : decide (M.step s e = t) with
      | false => rw [hd] at h; cases h
      | true =>
        rw [hd] at h
        have hst : M.step s e = t := of_decide_eq_true hd
        have ⟨h1, h2⟩ := ih t h
        refine ⟨?_, ?_⟩
        · intro e' he'
          cases he' with
          | head => exact mem_of_elemB hel
          | tail _ hmem => exact h1 e' hmem
        · show bad (M.run (M.step s e) (rest.map Prod.fst))
          rw [hst]
          exact h2

theorem sometimes_of_checkSometimes [DecidableEq σ] [DecidableEq ε] (M : Machine σ ε)
    (bad : σ → Prop) [DecidablePred bad] (trace : List (ε × σ))
    (h : checkSometimes M bad trace = true) : M.Sometimes bad :=
  let ⟨h1, h2⟩ := replay_sound M bad trace M.init h
  ⟨trace.map Prod.fst, h1, h2⟩

end Factory
