/-
Factory.Basic: what follows from the statements alone. The induction that every "no"
certificate rests on is here, with the lemmas a writer needs to carry an answer about a
model over to a goal.
-/
import Factory.Statements

set_option autoImplicit false

namespace Factory.Machine

variable {σ ε : Type}

theorem run_append (M : Machine σ ε) (s : σ) (es fs : List ε) :
    M.run s (es ++ fs) = M.run (M.run s es) fs := by
  induction es generalizing s with
  | nil => rfl
  | cons e es ih => exact ih (M.step s e)

/-- Induction over histories: a property that holds at the start, survives every step on a
machine event and excludes `bad` gives `Never`, for histories of every length. -/
theorem never_of_invariant (M : Machine σ ε) (bad : σ → Prop) (Inv : σ → Prop)
    (hinit : Inv M.init)
    (hstep : ∀ s : σ, Inv s → ∀ e : ε, e ∈ M.events → Inv (M.step s e))
    (hbad : ∀ s : σ, Inv s → ¬ bad s) : M.Never bad := by
  have key : ∀ (es : List ε) (s : σ), Inv s → (∀ e : ε, e ∈ es → e ∈ M.events) →
      Inv (M.run s es) := by
    intro es
    induction es with
    | nil => intro s hs _; exact hs
    | cons e es ih =>
      intro s hs hall
      exact ih (M.step s e) (hstep s hs e (hall e (List.mem_cons_self ..)))
        (fun e' he' => hall e' (List.mem_cons_of_mem _ he'))
  intro es hall
  exact hbad _ (key es M.init hinit hall)

/-- "Yes" and "no" exclude each other, so one question never gets both answers. -/
theorem not_never_of_sometimes (M : Machine σ ε) (bad : σ → Prop) :
    M.Sometimes bad → ¬ M.Never bad := by
  intro ⟨es, hall, hb⟩ hn
  exact hn es hall hb

theorem not_sometimes_of_never (M : Machine σ ε) (bad : σ → Prop) :
    M.Never bad → ¬ M.Sometimes bad :=
  fun hn hs => not_never_of_sometimes M bad hs hn

/-- When the model proves that `events` lists every event, `Never` speaks about every list
of events whatsoever. Without that proof it speaks only about the listed events. -/
theorem Never.all_lists {M : Machine σ ε} {bad : σ → Prop} (h : M.Never bad)
    (complete : ∀ e : ε, e ∈ M.events) (es : List ε) : ¬ bad (M.run M.init es) :=
  h es (fun e _ => complete e)

/-- A "no" for a property is a "no" for everything that implies it. -/
theorem Never.weaken {M : Machine σ ε} {bad bad' : σ → Prop} (h : M.Never bad)
    (imp : ∀ s : σ, bad' s → bad s) : M.Never bad' :=
  fun es hall hb => h es hall (imp _ hb)

/-- A "yes" for a property is a "yes" for everything it implies. -/
theorem Sometimes.weaken {M : Machine σ ε} {bad bad' : σ → Prop} (h : M.Sometimes bad)
    (imp : ∀ s : σ, bad s → bad' s) : M.Sometimes bad' :=
  let ⟨es, hall, hb⟩ := h
  ⟨es, hall, imp _ hb⟩

/-- The witness of a "yes", without the side condition on its events. -/
theorem Sometimes.some_list {M : Machine σ ε} {bad : σ → Prop} (h : M.Sometimes bad) :
    ∃ es : List ε, bad (M.run M.init es) :=
  let ⟨es, _, hb⟩ := h
  ⟨es, hb⟩

end Factory.Machine
