---
name: factory-writing
description: How a factory-writer writes the files of one task of a component so that the gate accepts them - the templates, the grammar of Spec.lean, the checks of Check.lean that decide each goal one history at a time, the files after the freeze, the probe, the model and the tie to production with the observed step's adapter and proofs, and how a stuck proof ends. Preloaded into factory-writer; read it before writing any file of a component.
user-invocable: false
---

# Writing a component that passes the gate

The tools decide, not this text: `make check-spec`, `make build` and the gate print what is wrong
with file, line and column, and the scan hook blocks an edit with what to write instead. This is
what saves a round with them. The Lean pitfalls and the tactic ladder are in the skill
`factory-lean` (`.claude/skills/factory-lean/SKILL.md`).

## The templates

Before you write a file, read its template and the `README.md` beside it, under
`.claude/factory/templates/component/`. They are one complete placeholder component, a bell, that
passes both gates. **No tool copies a template**: write the component's own file after it,
replace every declaration, and keep the shape the README lists. A green template says the shape
is accepted, nothing about what you write after it.

| Task | Templates |
| :-- | :-- |
| `spec` | `Spec.lean`, `factory.json`, `Check.lean` |
| `bridge` | `Bridge.lean` |
| `implementation` | `Impl.lean`, `Proofs.lean`, `Verdict.lean` |
| `wrong-versions` | `Wrong.lean`, `wrong.json` |
| `model` | `Model.lean`, `model.json`, `tools/model.ts` |

The task `connect` has no template: the table format is in the header comment of
`.claude/factory/src/connect/table-format.ts`, and the observed step is shown by the sample's own
files, `components/bell/connect/production/alpha.ts` and `components/bell/ObservedProofs.lean`.

## The goals file (task `spec`)

Each goal is a statement about ANY implementation, written before the code exists. A feature goal
covers every sequence of calls from the start; a sub-goal covers a single call.

- **Imports**: none, or `Factory` modules only. Everything is in `namespace Spec`.
- **Names**: `Spec.Handler` (a structure with `State`, `init`, `step` and whatever the goals
  read), `Spec.GoalN`, `Spec.Goals` as exactly `Goal1 h ∧ Goal2 h ∧ …`; with sub-goals `Spec.SubN`,
  `Spec.SubGoals` and `def Spec.Bridge : Prop := ∀ h : Handler, SubGoals h → Goals h`. No statement
  constant takes an implicit, instance or universe argument.
- **Four comment openings**, one physical line each, one space inside the delimiters, directly
  above the declaration: `/-- Goal N: <sentence> -/` above `def GoalN (h : Handler) : Prop :=`,
  `/-- Sub-goal N: <sentence> -/` above `def SubN`, `/-- Assumption: <sentence> -/` above a
  structure field, a constructor or a def, `/-- Bound: <sentence> -/` above what limits the goals.
  N runs 1, 2, 3 with no gaps, and the four keywords appear nowhere else in the file.
- **The sentences are copied word for word** from `goals.md` and `world.md`. You never reword one,
  not even to mend a typo: that goes back to the person.
- **No sentence, and no part of one, in a string literal or a name.** The reader's bundle keeps
  them, and `make read-back` refuses a bundle in which a sentence survives.
- **An assumption is never a Lean axiom.** It is a field of `structure Spec.World`, a constructor,
  or a named hypothesis. A proof field says what the world never does: write it inline from
  `Bool`, `Nat` and `List` operations, so that `by decide` discharges it for one history.
- **Keep the world as large as the sentences allow.** A freedom left out makes every proof pass
  about a calmer world. A limit you need gets a `Bound:` line and never hides in a definition.
- **If the implementation that does nothing meets every goal, say so** in `backToThePerson`.

The template's world and first goal, inside `namespace Spec`:

```lean
/-- Bound: The world holds one bell, one button and one wire. -/
structure World where
  /-- Assumption: the wire delivers calls in any order and any number of times. -/
  calls : List Call
  /-- Whether the button was really pressed. -/
  pressed : Bool
  /-- Assumption: the wire delivers a press only if the button was really pressed. -/
  genuine : Call.press ∈ calls → pressed = true

/-- Goal 1: The bell rings exactly once if a press arrives, however many times the press arrives and whatever else arrives. -/
def Goal1 (h : Handler) : Prop :=
  ∀ w : World, Call.press ∈ w.calls → h.rings w.calls = 1
```

`factory.json` names what must be proven; its type is `Manifest` in
`.claude/factory/src/types.ts`. Every key is required and an unknown key is an error. `bridge` is
`null` without sub-goals; keep `requireWrongVersionPerGoal` at `true` unless your prompt says
otherwise. The template's:

```json
{
  "factory": 1,
  "component": "bell",
  "implementationType": "Spec.Handler",
  "implementation": "Impl.handler",
  "goals": [
    { "id": 1, "statement": "Spec.Goal1", "theorem": "Verdict.goal1" },
    { "id": 2, "statement": "Spec.Goal2", "theorem": "Verdict.goal2" }
  ],
  "top": { "statement": "Spec.Goals", "theorem": "Verdict.goals_hold" },
  "bridge": { "statement": "Spec.Bridge", "theorem": "Bridge.holds" },
  "frozen": ["Spec.lean", "factory.json", "goals.md", "world.md"],
  "requireWrongVersionPerGoal": true
}
```

`make build` compiles every Lean file of the folder. After a thaw the older files may no longer
compile against the new goals: a first error in `Spec.lean` is yours, one in another file shows
that `Spec.lean` compiled, and the task that owns that file repairs it.

## The checks file (task `spec`)

Before the freeze the person answers rows of behaviour blind, "should this happen?", and Lean
decides each one from the goals. Lean can only do that through `Check.lean`: per goal a check of
ONE history, and a theorem that the goal holds exactly when every admitted world passes it. The
rows tool, the probe and the gate use these names, letter for letter, in `namespace Check`:

- `structure World` with a field `calls : List Call` and one flag per field of `Spec.World` the
  goals read, **named after that field**: the person reads the flag's name in every row, and the
  tools refuse another name. `deriving DecidableEq, Repr`. Flags are `Bool`, `Nat` or an
  enumeration; a call or an answer is a constructor without data.
- `def allowed (w : World) : Bool`: the worlds the assumptions admit.
- per goal N that fits, `def okN (w : World) (rs : List Response) : Bool`, which looks only at
  the world and the answers `rs` the implementation gave to `w.calls`, and
  `theorem goalN : Factory.Decides …` with exactly the twelve names the template uses.
- `allCalls`, `allResponses`, `theorem allResponses_complete`, `def worlds (n : Nat)`,
  `theorem worlds_complete`, and `def machine`, which builds a `Spec.Handler` from a table of
  states: the tools need them to list histories and to build witnesses.

`Check.lean` imports `Spec` and `Factory` only; the gate refuses anything else. The template's
world, its first check and the theorem that ties the check to the goal:

```lean
/-- A world as data: the calls, and whether the button was really pressed. -/
structure World where
  calls : List Call
  pressed : Bool
  deriving DecidableEq, Repr

/-- The worlds the assumptions admit: a press arrives only if the button was really pressed. -/
def allowed (w : World) : Bool :=
  !(w.calls.contains .press) || w.pressed
```

```lean
/-- Goal 1 on one history. -/
def ok1 (w : World) (rs : List Response) : Bool :=
  !(w.calls.contains .press) || ringCount rs == 1
```

```lean
theorem goal1 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response
    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed
    Check.ok1 Spec.Goal1 := by
```

- **Prove both directions.** From the goal to the check, build a `Spec.World` from the check's
  world (the template's `⟨w.calls, w.pressed, fun _ => hpr⟩`); from the check to the goal, build
  a check's world from a `Spec.World`. A lemma that rewrites the goal's own count into a function
  of `Factory.answers` (the template's `ringsFrom_eq`) carries both.
- **World data the calls do not show** (how many coins were paid, whether a person went through)
  is taken at its worst: prove a lemma that the worst case is the one that matters, and let the
  check's world hold the calls alone. `tests/lean/rows/fixtures/turnstile/Check.lean` does this.
- **A goal that does not fit gets no `okN` and no `goalN`**: one that reads a view of the memory
  other than the answers (the template's `rung`), compares two histories, says that something
  must happen eventually, or ranges over unbounded data in the world that no worst case removes.
  Say which goals and why in `backToThePerson`: the person approves each of them without rows.
- **A goal with a check that you cannot tie to it** is not given a weaker check: that is a goal
  that does not fit, said so.

## The files after the freeze

| File | It holds |
| :-- | :-- |
| `Bridge.lean` | `theorem Bridge.holds : Spec.Bridge`; imports only `Spec` (and `Factory`), names no implementation |
| `Impl.lean` | `def Impl.handler : Spec.Handler`; rules that can be switched off as `inductive Impl.Rule` and `Impl.handlerWithout (off : List Rule)`, with `handler := handlerWithout []` |
| `Proofs.lean` | one `theorem Proofs.subN : Spec.SubN Impl.handler` per sub-goal; without sub-goals, the lemmas `Verdict.lean` uses |
| `Verdict.lean` | `theorem Verdict.goals_hold : Spec.Goals Impl.handler` and one `theorem Verdict.goalN : Spec.GoalN Impl.handler` per goal |
| `Wrong.lean` | one to three mistakes a developer would really make: `def Wrong.<name> : Spec.Handler` and `theorem Wrong.<name>_breaks_goalN : ¬ Spec.GoalN Wrong.<name>`, each from one concrete sequence of calls, the probe's; it imports `Impl` and `Check` |
| `wrong.json` | one entry per wrong version (type `WrongVersions`): `name`, `mistake` in plain words, `implementation`, `goal`, `theorem` |
| `Model.lean` | `Model.State`, `Model.Event`, `Model.machine : Factory.Machine Model.State Model.Event`, one `Model.without_<switch>` per switch, one `abbrev Model.<Q> (s : Model.State) : Prop` per question |
| `model.json` | the machine, `bounds`, `switches`, `questions` (type `ModelFile`); a question id is a letter then letters and digits; a switch id is letters and digits, never `all` |

The template's top theorem, inside `namespace Verdict`, and one wrong version, inside
`namespace Wrong`:

```lean
theorem goals_hold : Spec.Goals Impl.handler :=
  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩
```

```lean
def noDedupe : Handler := Impl.handlerWithout [.dedupe]
```

```lean
theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=
  Factory.not_of_check Check.goal1 Wrong.noDedupe ({ calls := [Spec.Call.press, Spec.Call.press], pressed := true } : Check.World) (by decide +kernel) (by decide +kernel)
```

- **The probe first.** Once `Impl.lean` builds, run `node .claude/factory/bin/probe.ts <name>`
  before you write a proof. For the implementation, each rule switched off, and each wrong version,
  it tries every history up to six calls in compiled Lean and prints each counterexample with
  `proof: Factory.not_of_check …`, a term Lean has checked. A counterexample for `Impl.handler`
  means the code is wrong: fix it before proving anything. The proof line of a wrong version's
  counterexample is its `_breaks_goalN` theorem, as above. "no counterexample up to k calls" is the
  tool's claim, never evidence; a rule nothing breaks goes to `backToThePerson`.

- **The bridge comes first** where there are sub-goals. With only `Spec.lean` and `Bridge.lean`
  the gate is red, because no goal is proven, and still prints `ok obligation:bridge` or
  `FAIL obligation:bridge`. If it will not prove, the sub-goals are too weak or a goal is false:
  say which, with the theorem you could prove and the one you could not. Both are frozen, so both
  go to `backToThePerson`.
- **A wrong version that will not break its goal is a finding**: the goal may say nothing. Say
  so in `backToThePerson`; never swap in an unrealistic mistake to make the count.
- **`tools/model.ts`** default-exports the model definition for the search tool. Keep the
  template's import line, `../../../.claude/factory/src/evidence/model.ts`, and the eight keys
  of the definition; its type is in that file. Plain deterministic TypeScript, ESM, relative
  imports ending in `.ts`, `import type`, no enum, no dependency.
- **Everything `model.json` names is declared in `Model.lean`**; the evidence gate checks it
  with its lines `declared:<constant>`. The tool is never trusted: Lean checks every row of a
  certificate against the `step` of `Model.machine`. Repair the tool or the model, never a
  certificate.
- **Say what the model leaves out** in `bounds`, one plain sentence each. Where `Model.lean` does
  not build its machine from `Impl.handlerWithout`, it is a second copy of the code: say that too.
- **A contract test** is one file `connect/contracts/<name>.test.ts` whose first line is
  `// Assumption: <sentence>`, word for word from `world.md`. It runs against the real service,
  never in the gate. Without credentials it fails; it never skips.

## The observed step (task `connect`)

Production's own decision code, run by a harness, is tied to the goals through a table: you write
the adapter and the proofs; the person runs the harness and approves the abstraction; the tools
write the rest.

- **The adapter** default-exports `defineAdapter({…})` from
  `.claude/factory/src/observe/observe.ts`; its type `Adapter` there lists the keys. It imports
  production's initial record and step function, never a copy. `alpha.state` maps a record to a
  flat object of booleans, whole numbers and short words, and `alpha.response` a response to a
  constructor name of the Spec's response type. `gamma` gives, per abstract state and per call,
  at least one production record and message, and two where a field α hides could matter: that
  is how the harness finds hidden state. `calls` lists every constructor of the Spec's call type
  in Lean's order, and `views` every other field of the handler. `historyDepth` (1 to 64) is the
  length up to which every history runs on production. `traces` names the histories Lean already
  produced, such as a wrong version's witness. The sample keeps its stand-in for production and
  the adapter in `connect/production/`; a real component keeps both with its production code.
- **You never run the harness**: it runs production's code, and the guard refuses `observe.ts`
  to every agent. Say in `backToThePerson` that the person runs
  `node .claude/factory/bin/observe.ts <name>` and approves the adapter by its hash,
  `connect/alpha.sha256`, which `factory.json` freezes.
- **`Observed.lean`** is generated: run `node .claude/factory/bin/connect.ts observed <name>`, never
  edit it. It declares `inductive Observed.State` with one constructor `s<i>` per abstract state
  and `def Observed.handler : Spec.Handler`, a `match` with one arm per row.
- **`ObservedProofs.lean`** imports `Observed`, and `Bridge` when you use it, and declares in
  `namespace ObservedProofs` one `theorem goalN : Spec.GoalN Observed.handler` per goal. The
  names are fixed: the connect gate asks for exactly `ObservedProofs.goalN`, of exactly that
  statement. With a bridge, prove the sub-goals of `Observed.handler` and apply `Bridge.holds`,
  as the sample does. A sub-goal about one call is settled by
  `intro s c; cases s <;> cases c <;> decide`: the generated state type is a plain enumeration, so
  `cases` splits it and `decide` reads each row. A statement about the start state takes `rfl`,
  because `decide` finds no instance through the definition of `Observed.handler`.
- **A goal production's step breaks** is not proven: prove
  `theorem goalN_broken : ¬ Spec.GoalN Observed.handler` from the history that breaks it, as a
  wrong version's theorem is proven, leave `goalN` out, and report it in `backToThePerson`. The
  connect gate lists the goal as `broken` and stays red: a finding about production, which
  production's code answers, never the goal.
- A row where production threw has no next state, so `connect.ts observed` writes no
  `Observed.lean`: a finding about production, for the person.

## A stuck proof ends one of three ways

Before you push a proof harder, try to refute it: state the refutation for one short sequence of
calls as an `example` at the end of your file, build, and remove the `example` afterwards.

1. **A counterexample.** A concrete sequence of calls breaks the goal for your code (the probe
   prints one): fix the code, and keep the sequence for a wrong version. If you stop before the
   fix, prove `theorem Verdict.goalN_refuted : ¬ Spec.GoalN Impl.handler` with the probe's proof
   line, leave `Verdict.goalN` out, and report it in `refuted`: the gate lists the goal as
   `refuted for this implementation` and stays red.
2. **A goal false for any code.** Prove exactly
   `theorem Verdict.goalN_false : Factory.FalseAsWritten Spec.Handler Spec.GoalN` in a
   `Verdict.lean` that imports `Factory`, leave `Verdict.goalN` and `Verdict.goals_hold` out, and
   report it in `falseAsWritten`. The gate lists the goal as `false as written` and stays red until
   the person changes it.
3. **An honest "unproven".** Leave the theorem out and say in `unproven` what you tried, where
   the proof stops and what you suspect. The gate lists the goal as `unproven`.

Never a weaker statement under the same theorem name.
