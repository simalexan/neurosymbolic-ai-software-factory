/-
Factory.Statements: the definitions that answers and verdicts are stated with.

This is the part of the library a reader has to believe. Every other file holds functions
that are only run inside proofs, and theorems about them, and Lean checks those. If a
definition below does not say what its comment says, every answer built on it says
something else too, and no proof will notice.

No definition here takes a level parameter, so an expected type can be built from
constant names alone: `Factory.Machine.Never State Event machine bad` is four arguments.
The first five definitions state answers and goals false as written; the last five state
behaviour rows (`answers`, `Decides`, `Forbids`, `AllowedUpTo`, `both`).
-/
set_option autoImplicit false

namespace Factory

/-- A state machine: a start state, a total and deterministic step function, and the finite
list of events the outside world may send. A choice the world makes belongs in the event. -/
structure Machine (σ ε : Type) where
  init : σ
  step : σ → ε → σ
  events : List ε

/-- The state reached from `s` after the events `es`, oldest event first. -/
def Machine.run {σ ε : Type} (M : Machine σ ε) : σ → List ε → σ
  | s, [] => s
  | s, e :: es => M.run (M.step s e) es

/-- "No": whatever finite list of events is sent, each one taken from `M.events`, in any
order and any number of times, the state reached from `M.init` is not bad. -/
def Machine.Never {σ ε : Type} (M : Machine σ ε) (bad : σ → Prop) : Prop :=
  ∀ es : List ε, (∀ e : ε, e ∈ es → e ∈ M.events) → ¬ bad (M.run M.init es)

/-- "Yes": some finite list of events, each one taken from `M.events`, leads from `M.init`
to a bad state. -/
def Machine.Sometimes {σ ε : Type} (M : Machine σ ε) (bad : σ → Prop) : Prop :=
  ∃ es : List ε, (∀ e : ε, e ∈ es → e ∈ M.events) ∧ bad (M.run M.init es)

/-- A goal is false as written when no implementation at all meets it.
`α` lives in `Type 1` because an implementation type that carries its own state type
(`structure Handler where State : Type ...`) does, and Lean has no automatic lifting. -/
def FalseAsWritten (α : Type 1) (G : α → Prop) : Prop :=
  ∀ a : α, ¬ G a

/-! Behaviour rows. An implementation `h : H` has a memory type `State h`, a start `init h` and
a total step `step h`; it sees only the calls, one after another, and gives one answer each.
`H` lives in `Type 1` for the reason given at `FalseAsWritten`. A world `w : W` holds the calls
that arrive (`calls w`) and the facts of the outside world the goals speak of. -/

/-- The answers a step function gives, from memory `s`, to `calls` one after another, oldest
first: one answer per call. -/
def answers {σ C R : Type} (step : σ → C → σ × R) : σ → List C → List R
  | _, [] => []
  | s, c :: cs => (step s c).2 :: answers step (step s c).1 cs

/-- `G` is decided one history at a time: an implementation meets `G` exactly when, for every
world `w` that `allowed` admits, `ok` accepts the answers the implementation gives, from its
start, to the calls of `w`. -/
def Decides (H : Type 1) (W C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (calls : W → List C) (allowed : W → Bool)
    (ok : W → List R → Bool) (G : H → Prop) : Prop :=
  ∀ h : H, G h ↔ ∀ w : W, allowed w = true → ok w (answers (step h) (init h) (calls w)) = true

/-- "Forbidden": every implementation that answers `rs` to the calls `cs`, from its start,
breaks `G`. -/
def Forbids (H : Type 1) (C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (G : H → Prop) (cs : List C) (rs : List R) :
    Prop :=
  ∀ h : H, answers (step h) (init h) cs = rs → ¬ G h

/-- "Allowed, up to `n` calls": some implementation answers `rs` to the calls `cs`, from its
start, and in every world of at most `n` calls that `allowed` admits gives answers that `ok`
accepts. It says nothing about longer histories. -/
def AllowedUpTo (H : Type 1) (W C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (calls : W → List C) (allowed : W → Bool)
    (ok : W → List R → Bool) (n : Nat) (cs : List C) (rs : List R) : Prop :=
  ∃ h : H, answers (step h) (init h) cs = rs ∧
    ∀ w : W, (calls w).length ≤ n → allowed w = true →
      ok w (answers (step h) (init h) (calls w)) = true

/-- Two checks of one history, both passed: how an allowed row names the checks of several
goals at once. -/
def both (W R : Type) (ok1 ok2 : W → List R → Bool) : W → List R → Bool :=
  fun w rs => ok1 w rs && ok2 w rs

end Factory
