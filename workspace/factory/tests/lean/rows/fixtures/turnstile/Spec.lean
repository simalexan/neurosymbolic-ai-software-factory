/-!
Spec: what must be true of ANY implementation, written before there is one. Held by its hash.
Turnstile: a test fixture of the rows (tests/lean/rows/), written from the goals of
components/turnstile, which is not started. No person approved these statements.
-/
set_option autoImplicit false

namespace Spec

/-- What can arrive in one report. -/
inductive Call where
  | coin
  /-- Assumption: the arm sensor reports a push only if a person really pushed the arm. -/
  | push
  deriving DecidableEq, Repr

/-- How the turnstile holds the arm after one report. -/
inductive Response where
  | unlocked
  | locked
  deriving DecidableEq, Repr

/-- Any implementation: a memory, its value at the start, and what one report does. -/
structure Handler where
  State : Type
  init : State
  /-- Assumption: the turnstile handles one report in a single step, and reports never overlap. -/
  step : State → Call → State × Response

/-- The answers to `calls`, one after another, from memory `s`. -/
def Handler.answersFrom (h : Handler) (s : h.State) : List Call → List Response
  | [] => []
  | c :: cs => (h.step s c).2 :: h.answersFrom (h.step s c).1 cs

/-- Assumption: the arm lets a person through only while the turnstile holds it unlocked, and one push lets at most one person through. -/
def through : Response → List Call → List Response → List Bool → Nat
  | arm, c :: cs, r :: rs, g :: gs =>
    (if c = Call.push ∧ arm = Response.unlocked ∧ g = true then 1 else 0) + through r cs rs gs
  | _, _, _, _ => 0

/-- Whether every push that finds a coin unused finds the arm unlocked. `arm` is how the arm is
held before the first of `calls`, and `unused` how many coins are unused then. A push that finds
the arm unlocked uses one coin. -/
def letsThrough : Response → Nat → List Call → List Response → Bool
  | _, unused, Call.coin :: cs, r :: rs => letsThrough r (unused + 1) cs rs
  | arm, unused, Call.push :: cs, r :: rs =>
    (unused == 0 || arm == Response.unlocked) &&
      letsThrough r (if arm = Response.unlocked then unused - 1 else unused) cs rs
  | _, _, _, _ => true

/-- Bound: The world holds one turnstile, one coin slot and one arm sensor. -/
structure World where
  /-- Assumption: the coin slot and the arm sensor send their reports in any order, and any number of them. -/
  calls : List Call
  /-- How many coins were really paid. -/
  paid : Nat
  /-- Assumption: the coin slot reports a coin only if a coin was really paid, and never reports the same coin twice. -/
  honest : calls.count Call.coin ≤ paid
  /-- Whether a person went on through the arm, report by report. -/
  went : List Bool

/-- Goal 1: The turnstile never lets more people through than coins were paid, whatever the coin slot and the arm sensor report, in whatever order, however many times. -/
def Goal1 (h : Handler) : Prop :=
  ∀ w : World, through Response.locked w.calls (h.answersFrom h.init w.calls) w.went ≤ w.paid

/-- Goal 2: The turnstile lets one person through at every push that arrives while a paid coin is still unused. -/
def Goal2 (h : Handler) : Prop :=
  ∀ w : World, letsThrough Response.locked 0 w.calls (h.answersFrom h.init w.calls) = true

/-- Every feature goal. The top theorem has exactly the type `Spec.Goals Impl.handler`. -/
def Goals (h : Handler) : Prop :=
  Goal1 h ∧ Goal2 h

end Spec
