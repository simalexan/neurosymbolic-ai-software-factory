# The certificate library

Lake package `factory`, library `Factory`. It serves steps 10 to 12 of `FACTORY.md`: a search tool answers a question about a small state machine, and Lean checks the answer. It also holds what the behaviour rows of step 4 are stated with and proven from (see "Behaviour rows" below).

- "No" comes with the full list of reachable states. Lean checks that the list starts at the start state, that every step from a listed state lands on a listed state, and that no listed state is bad. Induction then covers every history, however long.
- "Yes" comes with an order of events. Lean replays it one step at a time.

Lean runs its own step function on every row and every step. The tool that wrote the evidence is never trusted.

## What an answer claims

An answer is a theorem with one of two types. `Model.machine` and `Model.Q1` stand for the machine and the bad-state predicate of the question.

| Theorem | Type | In plain words |
| :-- | :-- | :-- |
| `answer_no` | `Factory.Machine.Never Model.machine Model.Q1` | Whatever finite list of events is sent, each taken from the machine's `events` list, in any order and any number of times, the state reached from the start state is not bad. |
| `answer_yes` | `Factory.Machine.Sometimes Model.machine Model.Q1` | Some finite list of events, each taken from the machine's `events` list, leads from the start state to a bad state. |

As a compiled expression each type is the statement applied to four constants: `Factory.Machine.Never Model.State Model.Event Model.machine Model.Q1`. No constant in it has a level parameter.

What the claim rests on:

- **Lean's kernel**, including its arithmetic on natural numbers.
- **Five definitions** in `Factory/Statements.lean`: `Machine`, `Machine.run`, `Machine.Never`, `Machine.Sometimes`, `FalseAsWritten`. That file is under 90 lines with the five of the rows, and imports nothing. It is the only part of this library a reader has to believe.
- **The model**: the machine and the predicate named in the type. The answer holds in the model. Whether the model matches the code that runs is a separate question (`FACTORY.md`, step 13).
- **The evidence gate**, for the fact that the theorem is what it seems: compiled from these sources in a fresh tree, with exactly this type, standard axioms only, and re-checked by the kernel. A build with the kernel check switched off accepts any file, and only that re-check sees it. This library cannot.

What the claim does not rest on: the search tool, the certificate, the emitter, and the checking functions in this library. The checking functions are proven sound once, in Lean, and those proofs use no axiom. A wrong checker could only refuse honest evidence.

What an answer does not say:

- Nothing about events that are not in the machine's `events` list. A model that proves its list complete gets every list of events through `Factory.Machine.Never.all_lists`.
- Nothing about a property of the history that the state does not record. "Rang twice" has to be a counter in the state, and the place where the counter stops is a bound of the model.
- Not that the listed states are all reachable or that their count is exact. Lean checks that the list is closed, which is what the proof needs. The count in `evidence.json` stays the tool's claim.
- Not that a "yes" trace is the shortest one. That stays the tool's claim too.
- Not that every honest list is accepted. That direction is tested (see "How this is checked"), not proven.

## Names

Pinned by the builders' brief, in `Factory/Statements.lean`:

```lean
structure Factory.Machine (σ ε : Type) where
  init : σ
  step : σ → ε → σ
  events : List ε

Factory.Machine.run       : {σ ε : Type} → Machine σ ε → σ → List ε → σ
Factory.Machine.Never     : {σ ε : Type} → Machine σ ε → (σ → Prop) → Prop
Factory.Machine.Sometimes : {σ ε : Type} → Machine σ ε → (σ → Prop) → Prop
Factory.FalseAsWritten    : (α : Type 1) → (α → Prop) → Prop      -- ∀ a : α, ¬ G a
```

`FalseAsWritten` takes `α : Type 1` where the brief wrote `Type`. An implementation type that carries its own state type (`structure Handler where State : Type ...`) lives in `Type 1`, and Lean does not lift it, so with `Type` the line `Factory.FalseAsWritten Spec.Handler Spec.Goal1` does not compile. The compiled expression is the one the brief gives: the constant applied to two constants. An implementation type that lives in `Type` cannot be used with it. `FalseGoal.lean` compiles the intended use; `Unsupported/TypeZero.lean` is the `Type` variant and must fail.

What certificate files use:

| Name | Type | Used for |
| :-- | :-- | :-- |
| `Factory.Tree`, `Factory.Tree.leaf`, `Factory.Tree.node` | `Tree (α : Type)`; `node : Tree α → α → Tree α → Tree α` | the list of rows, addressed by index |
| `Factory.Row.mk` | `σ → List Nat → Row σ` | one state and its successors |
| `Factory.checkNever` | `[DecidableEq σ] → Machine σ ε → (bad : σ → Prop) → [DecidablePred bad] → Tree (Row σ) → Bool` | the check for "no" |
| `Factory.never_of_checkNever` | `(M) (bad) (cert) : checkNever M bad cert = true → M.Never bad` | soundness of "no" |
| `Factory.checkSometimes` | `[DecidableEq σ] → [DecidableEq ε] → Machine σ ε → (bad : σ → Prop) → [DecidablePred bad] → List (ε × σ) → Bool` | the check for "yes" |
| `Factory.sometimes_of_checkSometimes` | `(M) (bad) (trace) : checkSometimes M bad trace = true → M.Sometimes bad` | soundness of "yes" |
| `Factory.checkStart` | `Machine σ ε → Tree (Row σ) → Bool` | chunked: row 0 is the start state |
| `Factory.checkRows` | `Machine σ ε → (bad) → (cert part : Tree (Row σ)) → Bool` | chunked: every row of `part` passes against `cert` |
| `Factory.checkRows_node`, `Factory.checkRows_leaf` | `checkRow M bad cert a = true → checkRows M bad cert l = true → checkRows M bad cert r = true → checkRows M bad cert (Tree.node l a r) = true` | chunked: join the pieces |
| `Factory.checkNever_of_rows` | `checkStart M cert = true → checkRows M bad cert cert = true → checkNever M bad cert = true` | chunked: the whole check from its parts |
| `Factory.checkClosed`, `Factory.checkNoneBad`, `Factory.never_of_checkClosed` | `(M) (bad) (cert) : checkClosed M cert = true → checkNoneBad bad cert = true → M.Never bad` | one list, several questions |

Instance arguments are left out of the last five rows.

For writers of proofs about a model, in `Factory/Basic.lean`:

| Name | Says |
| :-- | :-- |
| `Factory.Machine.Never.all_lists` | `M.Never bad → (∀ e, e ∈ M.events) → ∀ es, ¬ bad (M.run M.init es)` |
| `Factory.Machine.never_of_invariant` | a property that holds at the start, survives every step and excludes `bad` gives `Never` |
| `Factory.Machine.not_never_of_sometimes`, `not_sometimes_of_never` | one question never gets both answers |
| `Factory.Machine.Never.weaken`, `Sometimes.weaken` | carry an answer over to an implied or implying predicate |
| `Factory.Machine.Sometimes.some_list`, `Factory.Machine.run_append` | small helpers |

Every other name in the library is internal and may change.

## Behaviour rows

Before the freeze the person answers rows of behaviour blind, and Lean decides each from the goals
(GATE.md, "The behaviour rows"). Five more definitions in `Factory/Statements.lean` state those
verdicts, and the gate builds each expected type from constant names, as for an answer. None takes
a level parameter or an instance argument; `H : Type 1` for the reason given at `FalseAsWritten`.

```lean
def answers {σ C R : Type} (step : σ → C → σ × R) : σ → List C → List R
def Decides (H : Type 1) (W C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (calls : W → List C) (allowed : W → Bool)
    (ok : W → List R → Bool) (G : H → Prop) : Prop
def Forbids (H : Type 1) (C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (G : H → Prop) (cs : List C) (rs : List R) : Prop
def AllowedUpTo (H : Type 1) (W C R : Type) (State : H → Type) (init : (h : H) → State h)
    (step : (h : H) → State h → C → State h × R) (calls : W → List C) (allowed : W → Bool)
    (ok : W → List R → Bool) (n : Nat) (cs : List C) (rs : List R) : Prop
def both (W R : Type) (ok1 ok2 : W → List R → Bool) : W → List R → Bool
```

In plain words:

| Name | Says |
| :-- | :-- |
| `answers step s cs` | the answers a step function gives, from memory `s`, to the calls `cs` one after another: one answer per call |
| `Decides … ok G` | `G` holds of an implementation exactly when, in every world `allowed` admits, `ok` accepts the answers it gives to that world's calls from its start. A writer proves this per goal as `Check.goal<N>` |
| `Forbids … G cs rs` | every implementation that answers `rs` to `cs` from its start breaks `G` |
| `AllowedUpTo … ok n cs rs` | some implementation answers `rs` to `cs` from its start and, in every admitted world of at most `n` calls, gives answers `ok` accepts. Nothing about longer histories |
| `both W R ok1 ok2` | `ok1` and `ok2` both pass on one history: how one allowed row names the checks of several goals |

What a row's verdict rests on: Lean's kernel; these five definitions; the frozen goal and the
person's frozen answer, from which the gate builds the statement; and the writer's
`Check.goal<N>`, which the gate holds to the goal with exactly the statement above. It does not rest
on `Check.ok<N>` meaning anything in particular: `Decides` ties it to the goal.

The lemmas a row's proof is built from are in `Factory/Histories.lean`, each proven, none a
statement to believe: `forbids_of_prefix` (a row is forbidden when its first k calls are a world's
calls and the check fails the first k answers there: its own history, or a shorter part of it,
since an implementation answers each call before it sees the next), `forbids_of_next` (whatever
answer an implementation gives to one more call, the longer history is forbidden),
`allowedUpTo_of_check` (one implementation passes the check on every world of a complete list),
`not_of_check` (the probe's: one failing world refutes the goal for one implementation),
`answers_take`, `answers_append`, `listsUpTo` with `mem_listsUpTo`, `AllOf`, `Forbids.weaken`,
`Decides.and` and `tableStep` (a step function given as a table, for the witnesses).

## The model file

A model is ordinary Lean in `Model.lean`. This one is used by every example below.

<!-- file: Model.lean -->
```lean
import Factory

namespace Model

inductive Event where
  | press
  | ring
  | toggle
deriving DecidableEq

structure State where
  pressed : Bool
  rings : Nat
  light : Bool
deriving DecidableEq

/-- `once` is the rule "the bell rings only while it has not rung yet". The count stops at
two, so "rang twice" is something a single state can show. -/
def step (once : Bool) (s : State) : Event → State
  | .press => { s with pressed := true }
  | .ring =>
    if s.pressed = true ∧ (once = false ∨ s.rings = 0) then
      { s with rings := if s.rings < 2 then s.rings + 1 else s.rings }
    else s
  | .toggle => { s with light := !s.light }

def start : State := { pressed := false, rings := 0, light := false }

def events : List Event := [Event.press, Event.ring, Event.toggle]

def machine : Factory.Machine State Event :=
  { init := start, step := step true, events := events }

def without_once : Factory.Machine State Event :=
  { init := start, step := step false, events := events }

theorem events_complete : ∀ e : Event, e ∈ events := by
  intro e
  cases e <;> decide

/-- Can the bell ring twice? -/
abbrev Q1 (s : State) : Prop := s.rings ≥ 2

/-- Can the bell ring before the button is pressed? -/
abbrev Q2 (s : State) : Prop := s.rings ≥ 1 ∧ s.pressed = false

end Model
```

Constraints. The kernel evaluates the step function and compares states, once per transition, so everything it touches has to reduce by plain computation.

- **State and event types.** Enums, and records of enums, `Bool` and `Nat`, with `deriving DecidableEq` on each. `Option`, `List`, `Fin`, `Int`, `Char` and pairs also work as fields (compiled and checked in `Shapes.lean`). No `String`: the scout measured about 1 ms for one comparison of ten bytes, a hundred times a `Nat`. No functions, no proofs, no `Float`, no `Array`, no `HashMap`.
- **Machine types.** Every machine of a model has type `Factory.Machine Model.State Model.Event`, written with those two constants.
- **`step`.** Total and deterministic. A choice the outside world makes is an event. Without recursion, or with structural recursion only: no `partial`, no `termination_by`, no hash maps or hash sets, no string building.
- **`events`.** A list literal. If an event carries a value, the list names each value. A machine with a rule or an assumption removed may have its own list.
- **`events_complete`.** Optional. With it, `Never.all_lists` turns a "no" into a statement about every list of events.
- **Bad-state predicates.** One per question, true of a state where the thing asked about has happened, written as `abbrev Model.Q1 (s : Model.State) : Prop := …`. With `abbrev`, Lean finds the decision procedure by itself, provided the body is built from `=`, `≠`, `<`, `≤`, `∧`, `∨`, `¬`, `→`, `↔`, `if … then … else`, `∃ x ∈ [list], …`, `∀ x ∈ [list], …`, other `abbrev` predicates, or a Bool function compared with `true`. Two forms do not work: a `match` that returns a `Prop`, and a plain `def` without a hand-written instance. Put a `match` inside a Bool function and write `f s = true`. Each working form is compiled in `Shapes.lean`; both failing forms are in `Unsupported/` and must fail.

## Certificate files

One file per answer: `Certs/<question>_<switch>.lean`, with `all` in place of the switch for the full machine. Module and namespace are both `Certs.<question>_<switch>`. A question id starts with a letter, because it starts a Lean name. The emitter writes exactly one of `answer_no` and `answer_yes` into the file, and the evidence gate counts each only when this module declares it.

The three example files below are also test fixtures (`tests/lean/certlib/fixtures/Certs/`), and `tests/lean/certlib/bell.ts` holds their rows and trace as data. An emitter that prints those three files byte for byte from that data has the shapes right; `tests/lean/certlib/shapes.ts` is a reference writer that does.

Rules for all three shapes:

- The shape fixes every byte from `import Factory` to the final newline. Lines that start with `--` may stand above `import Factory`. Line ends are LF, there is no trailing space, and every blank line shown is one empty line.
- `STATE`, `EVENT`, `MACHINE`, `BAD` are the full constant names from `model.json`: the state type, the event type, the machine (the full one or the one for the switch) and the question's predicate. In the examples they are `Model.State`, `Model.Event`, `Model.machine` or `Model.without_once`, and `Model.Q1` or `Model.Q2`. Those names, the module name and the part called variable under each example are all that changes from one file to the next.
- A state is written as a closed Lean term on one line. It is elaborated against the known type `STATE`, so `{ pressed := true, rings := 0, light := false }` and `(Model.State.mk true 0 false)` both work (the second form is compiled in `Shapes.lean`). An event is written as its full constant name, or, when it carries a value, as one bracketed term such as `(Model.Event.pay 2)` (compiled and checked by the evidence part's till fixture, `tests/evidence/fixtures/till`).
- The only tactic is `by decide +kernel`. It hands the Bool equation straight to the kernel and adds no axiom. Plain `by decide` gives the same theorem and took 1.5 times as long at 500 and at 1,989 states. `native_decide` is not an option: the scout measured that it leaves an axiom of its own, which the audit rejects.
- No option is set anywhere: no `set_option`, no `open`, no attribute. Lean's defaults are enough at every size measured below.
- Certificate data is a `noncomputable def`. As a plain `def`, a list of 1,989 rows stops Lean's code generator with "maximum recursion depth has been reached".

These shapes are for the emitter. A verdict does not depend on them: the evidence gate accepts a certificate module that itself declares `answer_no` or `answer_yes` with the expected type, checked by the kernel on the standard axioms only.

### The "no" file

<!-- file: Certs/Q1_all.lean -->
```lean
import Factory
import Model

namespace Certs.Q1_all

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [5, 5, 3])
        Factory.Tree.leaf))
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      Factory.Tree.leaf))

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 cert cert_ok

end Certs.Q1_all
```

The variable part is the tree. Number the listed states 0 to n − 1 with the start state at 0; the order of the rest is free.

- **Row i** is `(Factory.Row.mk <state i> [j1, j2, …])` with one index per event of `MACHINE.events`, in that list's order: the number of the state that event leads to from state i. Indices are separated by a comma and a space.
- **The tree** puts row 0 at the root, an odd index i in the left subtree at position (i − 1) / 2, and an even index i > 0 in the right subtree at position (i − 2) / 2. Written out, the subtree that holds the rows `a·m + b` for m = 0, 1, 2, … is

```
tree(a, b, indent):
  if b ≥ n:  "Factory.Tree.leaf"
  else:      "(Factory.Tree.node" newline
             (indent + 2 spaces) tree(2a, a + b, indent + 2) newline
             (indent + 2 spaces) row b newline
             (indent + 2 spaces) tree(2a, 2a + b, indent + 2) ")"
```

and the certificate is two spaces followed by `tree(1, 0, 2)`. A wrong layout can only make Lean refuse the file.

### The "yes" file

<!-- file: Certs/Q1_once.lean -->
```lean
import Factory
import Model

namespace Certs.Q1_once

noncomputable def trace : List (Model.Event × Model.State) :=
  [(Model.Event.press, { pressed := true, rings := 0, light := false }),
   (Model.Event.ring, { pressed := true, rings := 1, light := false }),
   (Model.Event.ring, { pressed := true, rings := 2, light := false })]

theorem trace_ok : Factory.checkSometimes Model.without_once Model.Q1 trace = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_once Model.Q1 :=
  Factory.sometimes_of_checkSometimes Model.without_once Model.Q1 trace trace_ok

end Certs.Q1_once
```

The variable part is the trace: one pair per event, oldest first, each `(<event>, <the state it leads to>)`. Every event has to be one of `MACHINE.events`. Pairs are separated by a comma and a newline, and each line after the first starts with three spaces. When the start state is already bad the trace is `[]`. Lean recomputes every state; the listed ones keep each kernel step small and make a refused trace readable.

### The chunked "no" file

The kernel keeps its caches for the length of one declaration, so one large check holds a lot of memory. The chunked shape checks the same tree in pieces, one theorem each. Use it when n × k is more than 8,000, where k is the number of events. The depth d is the smallest whole number, 1 or more, with n × k / 2^d at most 4,000.

The example is the six-state list again, cut at depth 1 so that it fits on a page.

<!-- file: Certs/Q2_all.lean -->
```lean
import Factory
import Model

namespace Certs.Q2_all

noncomputable def cert_c0 : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
      Factory.Tree.leaf)
    (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { pressed := true, rings := 1, light := true } [5, 5, 3])
      Factory.Tree.leaf))

noncomputable def cert_c1 : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
      Factory.Tree.leaf)
    (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
    Factory.Tree.leaf)

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    cert_c0
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    cert_c1)

theorem chunk_0 : Factory.checkRows Model.machine Model.Q2 cert cert_c0 = true := by decide +kernel

theorem chunk_1 : Factory.checkRows Model.machine Model.Q2 cert cert_c1 = true := by decide +kernel

theorem rows_ok : Factory.checkRows Model.machine Model.Q2 cert cert = true :=
  (Factory.checkRows_node (by decide +kernel) chunk_0 chunk_1)

theorem start_ok : Factory.checkStart Model.machine cert = true := by decide +kernel

theorem cert_ok : Factory.checkNever Model.machine Model.Q2 cert = true :=
  Factory.checkNever_of_rows start_ok rows_ok

theorem answer_no : Factory.Machine.Never Model.machine Model.Q2 :=
  Factory.never_of_checkNever Model.machine Model.Q2 cert cert_ok

end Certs.Q2_all
```

The tree is the same tree. Every subtree whose root lies d levels below the root becomes a definition of its own, numbered from 0 in the order the text meets them (left before right), and the top of the tree names them:

```
top(a, b, indent, level):
  if b ≥ n:       "Factory.Tree.leaf"
  if level = d:   define  cert_c<next number>  as  tree(a, b, 2);  write its name
  else:           as tree, with top(…, level + 1) for the two subtrees

proof(a, b, level):
  if b ≥ n:       "Factory.checkRows_leaf"
  if level = d:   "chunk_<next number>"
  else:           "(Factory.checkRows_node (by decide +kernel) " proof(2a, a + b, level + 1)
                  " " proof(2a, 2a + b, level + 1) ")"
```

The file holds, in this order: the chunk definitions, `cert` as `top(1, 0, 2, 0)`, one `chunk_<k>` theorem per chunk, `rows_ok` with `proof(1, 0, 0)` on one line, then `start_ok`, `cert_ok` and `answer_no`. A subtree that would start past the last row is a leaf and gets no number. Each `(by decide +kernel)` inside `rows_ok` checks one row above the chunks.

## One list, several questions

Checking that a list is closed costs almost the whole check and does not depend on the question. `checkClosed` does that part once, and `checkNoneBad` is one cheap pass per question.

<!-- file: Split.lean -->
```lean
import Factory
import Model
import Certs.Q1_all

namespace Split

theorem closed_ok : Factory.checkClosed Model.machine Certs.Q1_all.cert = true := by decide +kernel

theorem q1_none_bad : Factory.checkNoneBad Model.Q1 Certs.Q1_all.cert = true := by decide +kernel

theorem q1 : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkClosed Model.machine Model.Q1 Certs.Q1_all.cert closed_ok q1_none_bad

theorem q2_none_bad : Factory.checkNoneBad Model.Q2 Certs.Q1_all.cert = true := by decide +kernel

theorem q2 : Factory.Machine.Never Model.machine Model.Q2 :=
  Factory.never_of_checkClosed Model.machine Model.Q2 Certs.Q1_all.cert closed_ok q2_none_bad

theorem q1_all_lists (es : List Model.Event) : ¬ Model.Q1 (Model.machine.run Model.machine.init es) :=
  q1.all_lists Model.events_complete es

end Split
```

On a compiled list of 1,989 states the closed check took 1.9 s once and each question 0.07 s after it, against 1.9 s per question for the whole check (start-up taken off). The three file shapes above do not use this form, because it needs a module that several answers share and the component layout names one file per answer. For a large list, `checkClosedRows`, `checkClosedRows_node`, `checkClosed_of_rows` and `checkNoneBad_node` cut both passes into chunks the same way.

## Measurements

One `lean -M 4096` process per certificate file, on an Apple arm64 machine with 12 cores while other builds were running. Seconds are processor time (user plus system), the middle of three runs. A file that only imports the library and a model takes 0.16 s and 376 MB, so that much of every row is start-up. The machine is the one in `tests/lean/certlib/synthetic.ts`: records of six fields, six events.

| Shape | States | Transitions | Seconds | Peak memory |
| :-- | --: | --: | --: | --: |
| "no" | 63 | 378 | 0.25 | 408 MB |
| "no" | 500 | 3,000 | 1.0 | 569 MB |
| "no" | 1,989 | 11,934 | 4.2 | 1,126 MB |
| "no", chunked, d = 2 | 1,989 | 11,934 | 3.7 | 724 MB |
| "no" | 4,988 | 29,928 | 10.4 | 2,197 MB |
| "no", chunked, d = 3 | 4,988 | 29,928 | 10.4 | 1,000 MB |
| "yes", 8 events | 63 | | 0.18 | 386 MB |
| "yes", 21 events | 500 | | 0.20 | 387 MB |
| "yes", 38 events | 1,989 | | 0.24 | 391 MB |
| "yes", 2,994 events | | | 2.6 | 761 MB |

About half the time of a "no" file goes into reading the list and half into checking it. Nothing above 5,000 states was run here; the scout's run at 20,228 states (25 s, chunked) was not repeated.

The other kernels shipped with the toolchain accept these modules as well. Measured once by hand on the 1,989-state module, not by the tests: `leanchecker` on the compiled module 2.5 s; on an export of the module and everything it depends on, `leanchecker` 2.0 s, `nanoda_bin` 1.6 s and `lean4lean` 2.9 s. With the chunked shape their peak memory fell from 642, 1,087 and 610 MB to 261, 302 and 226 MB.

Lake compiles certificate modules in parallel, so the memory of a build is the sum over the modules being compiled at once. Each Lean process is capped with `weakLeanArgs = ["-M", "4096"]`: in this library's `lakefile.toml` for its own modules, in the lakefile the gate generates for a component's modules, and in the lakefiles the tests generate. Past the cap Lean stops with "(kernel) excessive memory consumption detected" and the file is refused. The cap counts Lean's own heap and is looked at from time to time: measured at lower caps, a process was stopped 0.2 to 0.7 GB of resident memory above the number given, and the 0.4 GB of mapped library files do not count. It is a cap per process, not for the build.

To measure again: `node --test .claude/factory/tests/lean/certlib/scale.test.ts` from the workspace prints the seconds of each Lake build at 63, 500 and 1,989 states.

## How this is checked

`tests/lean/certlib/` holds the tests. Run them from the workspace with `node .claude/factory/bin/run-tests.ts .claude/factory tests/lean/certlib`. Each test file copies the library sources into a fresh temporary tree, writes the lakefile itself and runs Lake with a scrubbed environment and no cache.

- **Accepted.** The model, the three certificate files and `Split.lean` above compile, and the README's copies are compared with those files byte for byte. So do `Shapes.lean` (the predicate forms and field types that work) and `FalseGoal.lean`.
- **Refused.** Eight planted faults, one module each under `fixtures/Faults/`, must fail on the line of the false claim and leave no compiled module: a reachable state left off the list, a wrong successor index, a row with a successor missing, a bad state on the list, a wrong start state, a trace with a wrong step, a trace that does not end in a bad state, a trace with an event the machine does not list. `fixtures/Planted.lean` holds the wrong evidence, with Lean's proof that the checker answers `false` on each and which part of the check fails.
- **At size.** The three shapes at 63, 500 and 1,989 states, and five planted faults at 500 states, each failing in the theorem it belongs to.
- **Types and axioms.** A probe reads the compiled modules as data. Every accepted answer is a theorem with no level parameter and exactly the expected expression as its type. The soundness theorems rest on no axiom. The only axioms anywhere in the library are `propext` and `Quot.sound`, in five helper lemmas that Lean generates for the data types and the replay function, and in the lemmas of `Factory/Histories.lean`.
- **The rows.** `tests/lean/rows/` decides rows of the sample and of a second shape of goal (`fixtures/turnstile`) through these lemmas, in the rows tool and in the gate; `tests/lean/certlib/sources.test.ts` holds `Statements.lean` to its ten names and 90 lines.
- **Sources.** No library file contains `sorry` or any other construct on the test's banned list, and the only option set is `autoImplicit false`.

Soundness is proven, so none of these tests is what makes an accepted answer true. The planted faults test the other direction: wrong evidence is refused even where the answer happens to be true, which is how a bug in a search tool shows.

## What is left out

- A refused certificate does not say which row failed. Lean reports the theorem. A tool should check its own list before it writes one.
- The count of states and the shortness of a trace are not checked (see "What an answer claims").
- A model with an empty `events` list is asked only about its start state, and a predicate that is never true always gets a "no". Those are faults of the model, and reading the model is how they are found.
- Models in which the outside world chooses among several outcomes of one event were not tried. Events that carry values were not tried by this library's own tests; the evidence part's till fixture compiles one such model and its certificates.
- In place, `lake build` in this folder is for development only. A verdict comes from the gate's own build in a fresh tree.
