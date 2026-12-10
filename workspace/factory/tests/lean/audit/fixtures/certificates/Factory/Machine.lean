/-!
A stand-in for the kit library, just large enough for the auditor's tests: the names and the
argument order the brief fixes for `Factory.Machine`, `Never` and `Sometimes`, with one soundness
theorem each. The real library lives in the kit's `lean` folder and is not used here.
-/

namespace Factory

/-- A machine: a start state, what one event does, and the events the outside world may send. -/
structure Machine (σ ε : Type) where
  init : σ
  step : σ → ε → σ
  events : List ε

namespace Machine

variable {σ ε : Type}

/-- The state reached from `s` after the events of `es`, in order. -/
def run (M : Machine σ ε) (s : σ) : List ε → σ
  | [] => s
  | e :: es => M.run (M.step s e) es

/-- No list of events drawn from `M.events` reaches a bad state. -/
def Never (M : Machine σ ε) (bad : σ → Prop) : Prop :=
  ∀ es : List ε, (∀ e, e ∈ es → e ∈ M.events) → ¬ bad (M.run M.init es)

/-- Some list of events drawn from `M.events` reaches a bad state. -/
def Sometimes (M : Machine σ ε) (bad : σ → Prop) : Prop :=
  ∃ es : List ε, (∀ e, e ∈ es → e ∈ M.events) ∧ bad (M.run M.init es)

/-- An invariant that holds at the start, survives every listed event and excludes `bad`. -/
theorem never_of_invariant (M : Machine σ ε) (bad inv : σ → Prop)
    (start : inv M.init)
    (step : ∀ s e, inv s → e ∈ M.events → inv (M.step s e))
    (safe : ∀ s, inv s → ¬ bad s) : M.Never bad := by
  have reach : ∀ (es : List ε) (s : σ), inv s → (∀ e, e ∈ es → e ∈ M.events) → inv (M.run s es) := by
    intro es
    induction es with
    | nil => intro s hs _; exact hs
    | cons e es ih =>
      intro s hs hmem
      exact ih (M.step s e) (step s e hs (hmem e List.mem_cons_self))
        (fun e' h' => hmem e' (List.mem_cons_of_mem _ h'))
  intro es hmem
  exact safe _ (reach es M.init start hmem)

/-- A concrete list of listed events that ends in a bad state. -/
theorem sometimes_of_trace (M : Machine σ ε) (bad : σ → Prop) (es : List ε)
    (listed : ∀ e, e ∈ es → e ∈ M.events) (ends : bad (M.run M.init es)) : M.Sometimes bad :=
  ⟨es, listed, ends⟩

end Machine

/-- A goal that no implementation can meet. -/
def FalseAsWritten (α : Type) (G : α → Prop) : Prop := ∀ a : α, ¬ G a

end Factory
