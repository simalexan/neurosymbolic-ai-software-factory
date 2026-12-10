/-
Factory.Rows: the row of a "no" certificate and the checks every form of the certificate
shares. A search tool lists the states it reached; each row holds one state and, for each
event of `M.events` in order, the index of the row the tool says that event leads to.

Lean never takes the tool's word for a step. `succOk` recomputes `M.step` with Lean's own
definition and compares it with the state found at the index the row names.
-/
import Factory.Basic
import Factory.Tree

set_option autoImplicit false

namespace Factory

/-- One listed state and, for each event of the machine in order, the index of the row that
event leads to. -/
structure Row (σ : Type) where
  state : σ
  succ : List Nat

variable {σ ε : Type}

/-- The state listed at index `i` of a certificate, if there is one. -/
noncomputable def stateAt (cert : Tree (Row σ)) (i : Nat) : Option σ :=
  Option.rec (motive := fun _ => Option σ) none (fun r => some r.state) (cert.lookup i)

theorem stateAt_some {cert : Tree (Row σ)} {i : Nat} {t : σ} (h : stateAt cert i = some t) :
    ∃ r : Row σ, cert.lookup i = some r ∧ r.state = t := by
  unfold stateAt at h
  cases hl : cert.lookup i with
  | none => rw [hl] at h; cases h
  | some r => rw [hl] at h; cases h; exact ⟨r, rfl, rfl⟩

/-- The successors of one state: one index per event, no more and no fewer, and the state
found at each index equals Lean's own `M.step`. `found` is the certificate's lookup. -/
noncomputable def succOk [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ)
    (es : List ε) : List Nat → Bool :=
  List.rec (motive := fun _ => List Nat → Bool)
    (fun is => List.rec (motive := fun _ => Bool) true (fun _ _ _ => false) is)
    (fun e _ rest is =>
      List.rec (motive := fun _ => Bool) false
        (fun i is' _ =>
          Option.rec (motive := fun _ => Bool) false
            (fun t => cond (decide (t = M.step s e)) (rest is') false) (found i))
        is)
    es

theorem succOk_nil_nil [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ) :
    succOk M found s [] [] = true := rfl

theorem succOk_nil_cons [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ)
    (i : Nat) (is : List Nat) : succOk M found s [] (i :: is) = false := rfl

theorem succOk_cons_nil [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ)
    (e : ε) (es : List ε) : succOk M found s (e :: es) [] = false := rfl

theorem succOk_cons_cons [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ)
    (e : ε) (es : List ε) (i : Nat) (is : List Nat) :
    succOk M found s (e :: es) (i :: is) =
      Option.rec (motive := fun _ => Bool) false
        (fun t => cond (decide (t = M.step s e)) (succOk M found s es is) false) (found i) := rfl

theorem succOk_sound [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) (s : σ) :
    ∀ (es : List ε) (is : List Nat), succOk M found s es is = true →
      ∀ e : ε, e ∈ es → ∃ i : Nat, found i = some (M.step s e) := by
  intro es
  induction es with
  | nil => intro _ _ e he; cases he
  | cons e es ih =>
    intro is h e' he'
    cases is with
    | nil => rw [succOk_cons_nil] at h; cases h
    | cons i is =>
      rw [succOk_cons_cons] at h
      cases hf : found i with
      | none => rw [hf] at h; cases h
      | some t =>
        rw [hf] at h
        have h' : cond (decide (t = M.step s e)) (succOk M found s es is) false = true := h
        cases hd : decide (t = M.step s e) with
        | false => rw [hd] at h'; cases h'
        | true =>
          rw [hd] at h'
          have ht : t = M.step s e := of_decide_eq_true hd
          cases he' with
          | head => exact ⟨i, by rw [hf, ht]⟩
          | tail _ hmem => exact ih is h' e' hmem

/-- One row passes when its state is not bad and its successors check out. -/
noncomputable def rowOk [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop) [DecidablePred bad]
    (found : Nat → Option σ) (r : Row σ) : Bool :=
  cond (decide (bad r.state)) false (succOk M found r.state M.events r.succ)

theorem rowOk_sound [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop) [DecidablePred bad]
    (found : Nat → Option σ) (r : Row σ) (h : rowOk M bad found r = true) :
    ¬ bad r.state ∧ succOk M found r.state M.events r.succ = true := by
  unfold rowOk at h
  cases hd : decide (bad r.state) with
  | true => rw [hd] at h; cases h
  | false => rw [hd] at h; exact ⟨of_decide_eq_false hd, h⟩

/-- Index 0 holds the machine's start state. -/
noncomputable def startOk [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ) : Bool :=
  Option.rec (motive := fun _ => Bool) false (fun t => decide (t = M.init)) (found 0)

theorem startOk_sound [DecidableEq σ] (M : Machine σ ε) (found : Nat → Option σ)
    (h : startOk M found = true) : found 0 = some M.init := by
  unfold startOk at h
  cases hf : found 0 with
  | none => rw [hf] at h; cases h
  | some t =>
    rw [hf] at h
    have ht : t = M.init := of_decide_eq_true h
    rw [ht]

/-- Index 0 of the certificate holds `M.init`. -/
noncomputable def checkStart [DecidableEq σ] (M : Machine σ ε) (cert : Tree (Row σ)) : Bool :=
  startOk M (stateAt cert)

/-- Why a passed certificate proves `Never`: "this state is on the list" is an invariant.
It holds of the start state, every step from a listed state lands on a listed state, and no
listed state is bad. `never_of_invariant` then covers histories of every length. -/
theorem never_of_rows [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop) [DecidablePred bad]
    (found : Nat → Option σ) (hstart : startOk M found = true)
    (hrows : ∀ (i : Nat) (t : σ), found i = some t →
      ∃ r : Row σ, r.state = t ∧ rowOk M bad found r = true) :
    M.Never bad := by
  apply Machine.never_of_invariant M bad (fun s => ∃ i : Nat, found i = some s)
  · exact ⟨0, startOk_sound M found hstart⟩
  · intro s ⟨i, hi⟩ e he
    have ⟨r, hr, hok⟩ := hrows i s hi
    have hsucc := (rowOk_sound M bad found r hok).2
    rw [hr] at hsucc
    exact succOk_sound M found s M.events r.succ hsucc e he
  · intro s ⟨i, hi⟩ hb
    have ⟨r, hr, hok⟩ := hrows i s hi
    have hnot := (rowOk_sound M bad found r hok).1
    rw [hr] at hnot
    exact hnot hb

end Factory
