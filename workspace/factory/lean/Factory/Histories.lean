/-
Factory.Histories: what follows from `Decides`, `Forbids` and `AllowedUpTo`. A row of
behaviour is decided by one of three lemmas below, each closed by `decide +kernel` on a
concrete history; a probe's counterexample by `not_of_check`.

Nothing here is a statement a reader has to believe: every lemma is proven, from the five
definitions at the end of `Factory/Statements.lean`.
-/
import Factory.Statements

set_option autoImplicit false

namespace Factory

section
variable {σ C R : Type}

/-- The memory a step function reaches from `s` after the calls `cs`. -/
def after (step : σ → C → σ × R) : σ → List C → σ
  | s, [] => s
  | s, c :: cs => after step (step s c).1 cs

theorem answers_nil (step : σ → C → σ × R) (s : σ) : answers step s [] = [] := rfl

theorem answers_cons (step : σ → C → σ × R) (s : σ) (c : C) (cs : List C) :
    answers step s (c :: cs) = (step s c).2 :: answers step (step s c).1 cs := rfl

theorem answers_length (step : σ → C → σ × R) :
    ∀ (s : σ) (cs : List C), (answers step s cs).length = cs.length := by
  intro s cs
  induction cs generalizing s with
  | nil => rfl
  | cons c cs ih => simp [answers, ih]

theorem answers_append (step : σ → C → σ × R) :
    ∀ (s : σ) (cs ds : List C),
      answers step s (cs ++ ds) = answers step s cs ++ answers step (after step s cs) ds := by
  intro s cs ds
  induction cs generalizing s with
  | nil => rfl
  | cons c cs ih => simp [answers, after, ih]

/-- The answers to the first `k` calls are the first `k` answers. -/
theorem answers_take (step : σ → C → σ × R) :
    ∀ (s : σ) (cs : List C) (k : Nat), answers step s (cs.take k) = (answers step s cs).take k := by
  intro s cs
  induction cs generalizing s with
  | nil => intro k; simp [answers]
  | cons c cs ih =>
    intro k
    cases k with
    | zero => rfl
    | succ k => simp [answers, ih]

/-- Every list over `xs` of length exactly `k`. -/
def listsOfLength {α : Type} (xs : List α) : Nat → List (List α)
  | 0 => [[]]
  | k + 1 => xs.flatMap fun x => (listsOfLength xs k).map fun l => x :: l

/-- Every list over `xs` of length at most `n`, shortest first. -/
def listsUpTo {α : Type} (xs : List α) (n : Nat) : List (List α) :=
  (List.range (n + 1)).flatMap (listsOfLength xs)

theorem mem_listsOfLength {α : Type} (xs : List α) :
    ∀ (l : List α), (∀ x, x ∈ l → x ∈ xs) → l ∈ listsOfLength xs l.length := by
  intro l
  induction l with
  | nil => intro _; simp [listsOfLength]
  | cons x l ih =>
    intro hall
    have hl : l ∈ listsOfLength xs l.length := ih (fun y hy => hall y (by simp [hy]))
    have hx : x ∈ xs := hall x (by simp)
    simp only [List.length_cons, listsOfLength, List.mem_flatMap, List.mem_map]
    exact ⟨x, hx, l, hl, rfl⟩

theorem mem_listsUpTo {α : Type} (xs : List α) (n : Nat) (l : List α)
    (hall : ∀ x, x ∈ l → x ∈ xs) (hlen : l.length ≤ n) : l ∈ listsUpTo xs n := by
  simp only [listsUpTo, List.mem_flatMap, List.mem_range]
  exact ⟨l.length, by omega, mem_listsOfLength xs l hall⟩

end

section
variable {H : Type 1} {W C R : Type} {State : H → Type} {init : (h : H) → State h}
  {step : (h : H) → State h → C → State h × R} {calls : W → List C} {allowed : W → Bool}

/-- The probe's lemma: one world in which the implementation's answers fail the check refutes
the goal for that implementation. -/
theorem not_of_check {ok : W → List R → Bool} {G : H → Prop}
    (hd : Decides H W C R State init step calls allowed ok G) (h : H) (w : W)
    (ha : allowed w = true) (hk : ok w (answers (step h) (init h) (calls w)) = false) : ¬ G h :=
  fun g => by
    have := (hd h).mp g w ha
    rw [hk] at this
    cases this

/-- A row is forbidden when its first `k` calls are the calls of a world the check admits and
the check fails the first `k` answers there. With `k` the whole row this is the row's own
history; with a shorter `k` an implementation that gives the row gives that shorter history
too, because it answers each call before it sees the next one. -/
theorem forbids_of_prefix {ok : W → List R → Bool} {G : H → Prop}
    (hd : Decides H W C R State init step calls allowed ok G) (cs : List C) (rs : List R)
    (k : Nat) (w : W) (hc : cs.take k = calls w) (ha : allowed w = true)
    (hk : ok w (rs.take k) = false) : Forbids H C R State init step G cs rs := by
  intro h hans g
  have hw := (hd h).mp g w ha
  rw [← hc, answers_take, hans, hk] at hw
  cases hw

/-- `P` holds of every entry of a list, as a chain of `∧`, so that a proof for a concrete list is
`⟨p₁, p₂, …, trivial⟩`. -/
abbrev AllOf {α : Type} (P : α → Prop) : List α → Prop
  | [] => True
  | a :: as => P a ∧ AllOf P as

theorem AllOf.mem {α : Type} {P : α → Prop} : ∀ {l : List α}, AllOf P l → ∀ a, a ∈ l → P a
  | [], _, _, h => by cases h
  | b :: bs, ⟨hb, hbs⟩, a, h => by
    cases h with
    | head => exact hb
    | tail _ h' => exact AllOf.mem hbs a h'

/-- A row is forbidden when, whatever the implementation answers to one more call `c`, the
longer history is forbidden: it answers each call before it sees the next, so it has to give
one of those answers. `resps` must hold every answer. -/
theorem forbids_of_next {G : H → Prop} (resps : List R) (hall : ∀ r : R, r ∈ resps)
    (cs : List C) (rs : List R) (c : C)
    (hnext : ∀ r : R, r ∈ resps → Forbids H C R State init step G (cs ++ [c]) (rs ++ [r])) :
    Forbids H C R State init step G cs rs := by
  intro h hans g
  let r := (step h (after (step h) (init h) cs) c).2
  have hans' : answers (step h) (init h) (cs ++ [c]) = rs ++ [r] := by
    rw [answers_append, hans]
    rfl
  exact hnext r (hall r) h hans' g

/-- What forbids one goal forbids every conjunction that holds it. -/
theorem Forbids.weaken {G G' : H → Prop} {cs : List C} {rs : List R}
    (hf : Forbids H C R State init step G cs rs) (himp : ∀ h : H, G' h → G h) :
    Forbids H C R State init step G' cs rs :=
  fun h hans g => hf h hans (himp h g)

/-- A row is allowed up to `n` calls when one implementation gives it and passes the check in
every world of a list that holds every world of at most `n` calls. -/
theorem allowedUpTo_of_check {ok : W → List R → Bool} (worlds : Nat → List W)
    (complete : ∀ (n : Nat) (w : W), (calls w).length ≤ n → w ∈ worlds n) (n : Nat)
    (cs : List C) (rs : List R) (h : H) (hans : answers (step h) (init h) cs = rs)
    (hall : (worlds n).all (fun w => !allowed w || ok w (answers (step h) (init h) (calls w))) = true) :
    AllowedUpTo H W C R State init step calls allowed ok n cs rs := by
  refine ⟨h, hans, fun w hlen ha => ?_⟩
  have hw := List.all_eq_true.mp hall w (complete n w hlen)
  rw [ha] at hw
  simpa using hw

/-- Two goals decided one history at a time give their conjunction, decided by both checks. -/
theorem Decides.and {ok1 ok2 : W → List R → Bool} {G1 G2 : H → Prop}
    (h1 : Decides H W C R State init step calls allowed ok1 G1)
    (h2 : Decides H W C R State init step calls allowed ok2 G2) :
    Decides H W C R State init step calls allowed (both W R ok1 ok2)
      (fun h => G1 h ∧ G2 h) := by
  intro h
  constructor
  · intro ⟨g1, g2⟩ w ha
    simp [both, (h1 h).mp g1 w ha, (h2 h).mp g2 w ha]
  · intro hall
    refine ⟨(h1 h).mpr fun w ha => ?_, (h2 h).mpr fun w ha => ?_⟩
    · have := hall w ha
      simp only [both, Bool.and_eq_true] at this
      exact this.1
    · have := hall w ha
      simp only [both, Bool.and_eq_true] at this
      exact this.2

end

/-- A step function given as a table, for the witnesses of allowed rows: the row of the table
for the memory and the call, or `dflt` when the table has none. -/
def tableStep {σ C R : Type} [DecidableEq σ] [DecidableEq C] (tbl : List ((σ × C) × (σ × R)))
    (dflt : σ × R) (s : σ) (c : C) : σ × R :=
  (tbl.lookup (s, c)).getD dflt

end Factory
