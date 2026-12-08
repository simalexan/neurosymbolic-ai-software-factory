# Evidence: questions about a model, checked by Lean

Steps 10 to 12 of [FACTORY.md](FACTORY.md) from the inside. A small program searches a
model of the component and answers a question such as "can the bell ring twice?" with "no"
or "yes". Every answer comes with evidence, and Lean checks that evidence with its own copy
of the machine. The program that found the answer is never trusted.

All paths below are relative to `workspace/`, the directory you start Claude Code in. The
exact text of a certificate file and the names of the Lean library are fixed in
[workspace/.claude/factory/lean/README.md](workspace/.claude/factory/lean/README.md). The
file formats are in [workspace/.claude/factory/README.md](workspace/.claude/factory/README.md).

## How the pieces fit

A component that wants answers adds three files, all written by a writer agent:

| File | Holds |
| :-- | :-- |
| `components/<name>/Model.lean` | the machine in Lean: `Model.State`, `Model.Event`, `Model.machine`, one `Model.without_<switch>` per rule or assumption that can be removed, one predicate `Model.<Q>` per question |
| `components/<name>/model.json` | the names of those constants, the questions and switches in plain words, and the model's bounds |
| `components/<name>/tools/model.ts` | the search tool's own copy of the machine, in TypeScript |

Two tools read them, and one gate decides:

1. `ask.ts` answers one question and prints the evidence in plain words. It writes nothing.
2. `evidence.ts` asks every question of the full machine and of each machine with one switch
   removed, and writes one certificate file per answer under `Certs/` and the record
   `evidence.json`.
3. The evidence gate compiles `Model.lean` and every certificate, and reports each answer as
   `no`, `yes` or `unchecked` ([GATE.md](GATE.md)).
4. `report.ts` puts the checked answers, and the map of what holds up each one, into
   `REPORT.md`.

The source is in `.claude/factory/src/evidence/`, the Lean library in
`.claude/factory/lean/`, the tests in `.claude/factory/tests/evidence/` (fast),
`.claude/factory/tests/lean/evidence/` and `.claude/factory/tests/lean/certlib/` (both run
Lean).

## What an answer claims, and what it rests on

An answer is a Lean theorem in a certificate module, with one of two statements:

| Theorem | Statement | In plain words |
| :-- | :-- | :-- |
| `answer_no` | `Factory.Machine.Never <machine> <bad>` | whatever finite list of events is sent, each one taken from the machine's `events` list, in any order and any number of times, the state reached from the start state is not bad |
| `answer_yes` | `Factory.Machine.Sometimes <machine> <bad>` | some finite list of such events leads from the start state to a bad state |

It rests on:

- **Lean's kernel.**
- **Five definitions** in `.claude/factory/lean/Factory/Statements.lean`: `Machine`,
  `Machine.run`, `Machine.Never`, `Machine.Sometimes` and `FalseAsWritten`. The file also holds
  the five that state the behaviour rows, is 87 lines and imports nothing. It is the part of the
  library a reader has to believe.
- **The model**: the machine and the predicate the statement names, as Lean compiled
  `Model.lean`. The answer holds in the model, within the bounds `model.json` lists. Whether
  the model matches the code that runs is step 13. Whether those Lean names mean what the
  sentences of `model.json` say is a person's reading of `Model.lean`: no tool compares them
  ([Limits](#limits)).
- **The evidence gate**, for the fact that the theorem is what it seems.

It does not rest on the search tool, the certificate, the emitter, or the checking functions
of the library. Those functions are proven sound once, in Lean. A wrong checker or a wrong
certificate can only make Lean refuse an honest answer.

## The model type

`tools/model.ts` default-exports a model definition. The type is `Model<S, E>` in
`.claude/factory/src/evidence/model.ts`, with exactly these eight keys:

| Key | Type | Meaning |
| :-- | :-- | :-- |
| `switches` | `readonly string[]` | the ids of the switches `step` understands: the same ids as `model.json` |
| `events` | `readonly E[]` | the events, **in the order of the Lean machine's `events` list** |
| `init` | `S` | the start state |
| `step` | `(state: S, event: E, off: ReadonlySet<string>) => S` | one step; `off.has("dedupe")` is true when that switch is removed |
| `bad` | `Record<string, (state: S) => boolean>` | one predicate per question id of `model.json` |
| `key` | `(state: S) => string` | a canonical string: two states are the same state exactly when their keys are equal |
| `leanState` | `(state: S) => string` | the state as a closed Lean term on one line |
| `leanEvent` | `(event: E) => string` | the event as a Lean term |

The sample's definition, from `components/bell/tools/model.ts`:

```ts
import { canonicalKey, defineModel, leanRecord } from "../../../.claude/factory/src/evidence/model.ts";

export default defineModel<State, Event>({
  switches: ["dedupe", "pressOnly", "genuine"],
  events: ["press", "noise", "forged"],
  init: { memory: false, rings: 0, arrived: false, pressed: false },
  step: (s, e, off) => {
    if (e === "press") return deliver({ ...s, pressed: true }, true, off);
    if (e === "noise") return deliver(s, false, off);
    return off.has("genuine") ? deliver(s, true, off) : s;
  },
  bad: {
    Q1: (s) => s.rings >= 2,
    Q2: (s) => s.rings >= 1 && !s.arrived,
  },
  key: canonicalKey,
  leanState: (s) => leanRecord({ memory: s.memory, rings: s.rings, arrived: s.arrived, pressed: s.pressed }),
  leanEvent: (e) => `Model.Event.${e}`,
});
```

What the tools hold a definition to:

- `defineModel` refuses an unknown or missing key, an empty `events` list, an empty `bad`
  and a switch id listed twice. The tools call it again with `model.json` and refuse a
  definition whose switch ids or question ids differ from the file's.
- `step` is total and deterministic and returns a new state. Listed states are frozen, so a
  `step` that changes its argument fails at the change.
- `off.has(id)` throws for an id that `switches` does not list. A misspelt id would
  otherwise answer false for ever, and the rule would look as if it held up nothing.
- `canonicalKey` is a ready-made `key` for plain data. It refuses a `Map`, a `Set`, a class
  instance and a number that is not finite.
- A term from `leanState` or `leanEvent` is one name, one whole number or one bracketed
  group, on one line, of letters, digits, `_ ' . , : = ( ) [ ] { } ⟨ ⟩`, single spaces and a
  minus directly before a number. No quote marks and no Lean keyword. `leanRecord` prints a
  structure instance in that form. The rule protects the shape of the certificate file, not
  its truth: Lean elaborates every term against the model's types.

**Loading a model runs the component's own TypeScript, in the tool's process and with your
rights.** There is no sandbox around it. The guard lets the writer agent run `ask.ts` and
`evidence.ts` without a prompt, knowing that ([GUARD.md](GUARD.md)).

## The search

`explore` in `.claude/factory/src/evidence/search.ts` lists every state the machine can
reach, breadth first: the start state is number 0, states are expanded in number order,
and events are tried in their listed order. So the same model gives the same list on every
run, and the first bad state on the list is a nearest one.

- "No": the list is complete and no listed state is bad. The evidence is the list: each
  state with, per event, the number of the state that event leads to.
- "Yes": some listed state is bad. The evidence is the order of events along which that
  state was first reached, each with the state it leads to.
- No answer: the search stopped at its limit and no listed state is bad. The limit is
  20,000 states unless `--max-states <n>` says otherwise.

That the list is complete and the trace is shortest is tested, not proven, and nothing
after the search relies on it.

## The tool's own check

Before anything is written, `checkRows` and `checkSteps` in
`.claude/factory/src/evidence/self-check.ts` ask of the evidence what Lean will ask, with
the TypeScript `step` in place of Lean's:

- row 0 is the start state; no listed state is bad; every row has one successor per event;
  each successor number names the state that step leads to;
- no state stands on two rows, and no two rows with different keys print the same Lean term;
- for a trace: every step is what the model computes, and the last state is bad.

There is no option that skips it. It exists because a refusal by Lean names only the
theorem, and this check names the row.

What it cannot see: a `tools/model.ts` whose step differs from the step of `Model.lean`.
Such a model passes this check and is refused by Lean. The same holds for an `events` list
in another order than Lean's: every "no" certificate is then refused, and nothing in
TypeScript can tell you why.

## The certificate shapes

`evidence.ts` writes `Certs/<question>_<switch>.lean` per answer, with `all` in place of
the switch for the full machine. Module and namespace are `Certs.<question>_<switch>`.
There are three shapes, fixed byte for byte in the library's README:

| Shape | When | The proof step |
| :-- | :-- | :-- |
| the "no" file | up to 8,000 transitions (states times events) | one `cert_ok : Factory.checkNever … = true := by decide +kernel` |
| the chunked "no" file | above 8,000 transitions | the same tree cut into subtrees at depth d, the smallest whole number from 1 up with transitions / 2^d at most 4,000; one `chunk_<k>` theorem per subtree, joined by `Factory.checkRows_node` |
| the "yes" file | every "yes" | one `trace_ok : Factory.checkSometimes … = true := by decide +kernel` |

The sample's `components/bell/Certs/Q1_all.lean`, a "no" over two states and three events:

```lean
import Factory
import Model

namespace Certs.Q1_all

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { memory := true, rings := 1, arrived := true, pressed := true } [1, 1, 1])
      Factory.Tree.leaf)
    (Factory.Row.mk { memory := false, rings := 0, arrived := false, pressed := false } [1, 0, 0])
    Factory.Tree.leaf)

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 cert cert_ok

end Certs.Q1_all
```

These shapes are for the emitter. A verdict does not depend on them: the evidence gate
accepts a certificate module that itself declares `answer_no` or `answer_yes` with the
expected statement, checked by the kernel on the standard axioms only. An answer declared in
another certificate file than its own counts for nothing, and a file that declares both
answers gets `unchecked`. Other declarations in a certificate file are not refused.

### Why a tree, and why these choices

The list of states is laid out as a Braun tree: row 0 at the root, an odd row `i` in the
left subtree at `(i − 1) / 2`, an even row above 0 in the right subtree at `(i − 2) / 2`.
The kernel then finds a row in about log₂ n steps. Three sets of numbers stand behind this.

**Before the kit was built**, a prototype of the library was measured with three ways of
looking a successor up, on records of six fields with six events (processor seconds and
peak memory). These runs are not part of the repository and were not repeated:

| Lookup | 63 states | 500 states | 1,989 states | 20,228 states |
| :-- | :-- | :-- | :-- | :-- |
| is the successor somewhere on a list | 0.89 s, 647 MB | no result after 120 s, at 7.4 GB | | |
| by number, in a list | 0.27 s | 3.4 s, 1.6 GB | no result after 150 s, at 7.6 GB | |
| by number, in a Braun tree | 0.18 s | 0.54 s, 525 MB | 2.0 s, 964 MB | 25.8 s, 6.5 GB; in chunks 25.3 s, 827 MB |

**The kit's own library**, measured by its builder with one `lean -M 4096` process per
certificate file (the table in the library's README has every row):

| Shape | States | Seconds | Peak memory |
| :-- | --: | --: | --: |
| "no" | 500 | 1.0 | 569 MB |
| "no" | 1,989 | 4.2 | 1,126 MB |
| "no", chunked | 1,989 | 3.7 | 724 MB |
| "no" | 4,988 | 10.4 | 2,197 MB |
| "no", chunked | 4,988 | 10.4 | 1,000 MB |

**The search tool's output**: the tests compile a model of 4,900 states in four chunks, and
one run by hand at 19,683 states and six events was accepted by Lean in 45.5 seconds under
the 4 GB cap. Nothing larger was tried.

The other choices, each from the same measurements:

- **`by decide +kernel`** hands the equation straight to the kernel and adds no axiom. It
  was the fastest closing step and the only one that needed no option at every size.
  `native_decide` leaves an axiom of its own, which the audit rejects.
- **`noncomputable def`** for the data: as a plain `def`, a list of about 2,000 rows stops
  Lean's code generator with "maximum recursion depth has been reached".
- **Chunks** bound memory, not time: the kernel keeps its caches for the length of one
  declaration.
- **No option is set** in a certificate file the emitter writes. The scan does not hold a file
  under `Certs/` to these shapes: it refuses any command but imports, `open`, `namespace`,
  `def`, `noncomputable def`, `abbrev`, `theorem` and the options every Lean file may set; any
  proof step but `by decide` and `by decide +kernel`; and any attribute
  ([SCAN-HOOK.md](SCAN-HOOK.md)). What a file under `Certs/` holds beyond that is the gate's
  business, by statement and by module, not by text.

## How Lean checks "no" and "yes"

Lean never takes the tool's word for a step. Both checkers run `M.step`, Lean's own
definition from `Model.lean`.

**"No"**, `checkNever M bad cert` in `.claude/factory/lean/Factory/CheckNever.lean` and
`Rows.lean`:

1. `checkStart`: the row at number 0 holds `M.init`.
2. `checkRows`: for every row, the state is not bad, the row has exactly one successor
   number per event of `M.events`, and the state found at each number equals `M.step` of
   the row's state and that event.

`never_of_checkNever` turns a passed check into `M.Never bad`. The argument is the one of
step 11: "this state is on the list" holds of the start state, survives every step, and
excludes a bad state, so induction covers every history, however long.

**"Yes"**, `checkSometimes M bad trace` in `CheckSometimes.lean`: the replay starts at
`M.init`. For each pair of the trace the event must be one of `M.events` and the listed
state must equal `M.step` of the state before; the last state must be bad.
`sometimes_of_checkSometimes` turns a passed check into `M.Sometimes bad`.

Both soundness theorems rest on no axiom. The other direction, that every honest list is
accepted, is tested and not proven.

## The planted-bug tests

Step 11 says that a bug planted in the search must be rejected by Lean. Three test files
hold the kit to that:

- `.claude/factory/tests/lean/evidence/planted.test.ts`: a search that skips one step,
  one that forgets which rule was removed, one that drops a reachable state, one that
  leaves an event out of every row, and a trace found for another machine. Lean rejects
  each, also where the "no" happens to be true. The last case is a TypeScript step that
  differs from the Lean step on one transition: it passes the tool's own check, and only
  Lean rejects it.
- `.claude/factory/tests/lean/certlib/`: eight faulty certificates under
  `fixtures/Faults/`, each of which must fail on the line of the false claim.
- `.claude/factory/tests/evidence/self-check.test.ts` (fast): the same kinds of fault
  against the tool's own check, which must name the row.

Run them with `make test-lean AREA=evidence` and `make test-lean AREA=certlib`.

## The map of what holds up each answer

Step 12 removes one rule or assumption at a time and asks every question again. In the kit
that is not a separate tool: `evidence.ts` already asks every question of every machine, so
a model with q questions and s switches has q × (s + 1) answers, each with its own
certificate and each checked by the evidence gate.

The map is then read off the verdict. For one switch and one question,
`holdsUp` in `.claude/factory/src/report/section-model.ts` compares the checked answer of
the machine `model.json` names as the full machine with the checked answer of the machine it
names for the switch. Both are Lean names, and the report prints them beside the sentences:

| The two answers | The report says |
| :-- | :-- |
| differ | the switch holds up that answer: "the answer for `Model.Q1` is no for `Model.machine` and yes for `Model.without_dedupe`" |
| are the same for every question | "Holds up nothing: a finding for the person", about the model's answers only |
| one of them is `unchecked`, or its own audit line contradicts it | "Not known" for that question; nothing is concluded |

A question whose answer is the same for the full machine and for every machine without one
switch is named too, as a finding for the person: no rule or assumption the model lists
decides it.

It appears in `REPORT.md` as two sections, each headed by the model's bounds:
`## Answers in the model`, the answers of the full machine, and
`## What holds up each answer`, one entry per switch. For the sample:

```
- Rule `dedupe`, Lean machine `Model.without_dedupe`, the sentence `The bell rings only if it has not rung yet.`
  - Holds up `Q1`: the answer for `Model.Q1` is no for `Model.machine` and yes for `Model.without_dedupe`.
- Rule `pressOnly`, Lean machine `Model.without_pressOnly`, the sentence `The bell rings only for a press.`
  - Holds up `Q2`: the answer for `Model.Q2` is no for `Model.machine` and yes for `Model.without_pressOnly`.
- Assumption `genuine`, Lean machine `Model.without_genuine`, the sentence `the wire delivers a press only if the button was really pressed.`
  - Holds up nothing: a finding for the person. Every question gets the same answer for `Model.without_genuine` as for `Model.machine`. This is about the model's answers only: whether a proof of a goal rests on this assumption is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).
```

Four things to know about it:

- **It is built from the evidence verdict and from `model.json`, never from
  `evidence.json`.** What the search tool claims reaches no check and no line of the report.
- **It compares Lean machines.** That `Model.without_dedupe` is the full machine with the
  rule `dedupe` removed is what `model.json` says, and no tool checks it. The report names
  each machine so that a reader of `Model.lean` can.
- **A switch that holds up nothing is a finding, not a failure.** It does not turn a gate
  red and does not make a report unclean. It goes back to the person. It speaks of the
  model's answers only.
- **In the sample, `genuine` holds up nothing on purpose**, so that a report shows what the
  finding looks like. Neither question asks about the button. The proofs still rest on the
  assumption: `Bridge.lean` uses `Spec.World.genuine`. A switch that holds up no answer of the
  model can be one a proof needs.

## The evidence gate's part

The gate builds the expected statements from `model.json` alone: for each question and
machine, `Factory.Machine.Never <state> <event> <machine> <bad>` for `answer_no` and the
same with `Sometimes` for `answer_yes`. So a certificate that proves a true statement about
another machine than the one it is filed under does not pass.

Three more things it holds a model to:

- **Everything `model.json` names is declared in the module `Model`** (the auditor's
  `declared:<constant>` lines). `model.json` is not frozen, so without this a certificate
  could be about a machine declared in a file nobody reads as the model.
- **Each answer is declared in its own certificate module.** `Certs.Q1_all.answer_no`
  counts only when the module `Certs.Q1_all`, the file `Certs/Q1_all.lean`, declares it
  (its `obligation:` line). An answer moved into another certificate file fails:
  `Certs.Q1_all.answer_no is declared in Certs.Q1_dedupe, not in its own module Certs.Q1_all`.
- **`Certs/` holds no certificate that `model.json` does not call for** (the `layout`
  check). `evidence.ts` removes such leftovers itself.

## Constraints on state and event types

The kernel evaluates the step function and compares states once per transition, so
everything it touches has to reduce by plain computation. The library's README states the
rules in full and names the fixture that compiles each form.

- **States and events**: enumerations, and records of enumerations, `Bool` and `Nat`, each
  with `deriving DecidableEq`. `Option`, `List`, `Fin`, `Int`, `Char` and pairs also work as
  fields. **No `String`**: one comparison of ten bytes was measured at about 1 ms, a hundred
  times a `Nat`. No function, no proof, no `Float`, no `Array`, no `HashMap`.
- **Machines**: every machine of a model has the type `Factory.Machine Model.State Model.Event`.
- **`step`**: total and deterministic, without recursion or with structural recursion only.
  A choice the outside world makes is an event.
- **`events`**: a list literal. If an event carries a value, the list names each value.
- **A question**: `abbrev Model.<Q> (s : Model.State) : Prop := …`, built from comparisons,
  `∧`, `∨`, `¬`, `→`, `↔`, `if`, bounded quantifiers, other `abbrev` predicates, or a Bool
  function compared with `true`. A `match` that returns a `Prop` and a plain `def` do not
  work.
- **A property of the history must be in the state.** "Rang twice" is a counter, and the
  place where the counter stops is a bound of the model. Write it into `bounds`.

## Limits

- **Size.** The search stops at 20,000 states by default. Lean has to check every listed
  state, and the measurements above stop near that size.
- **Memory.** Each Lean process that compiles a certificate is capped at 4,096 MB by the
  lakefile the gate generates. Past the cap the build fails and the gate names the file.
  Lake compiles modules side by side, so the cap is per process and not for the build.
- **Lean does not check that a "yes" trace is the shortest.** The word "shortest" in what
  `ask.ts` prints is the tool's claim.
- **Lean does not check that the list is exact.** It checks that the list is closed, which
  is what the proof needs. A list with a state that cannot be reached still passes, and the
  counts of states and transitions in `evidence.json` stay the tool's claim.
- **An answer speaks only of events on the machine's `events` list** and only of what the
  state records.
- **An empty or idle model passes.** A predicate that is never true always gets a "no".
  Reading the model is how that is found; no tool finds it.
- **What the model's Lean names mean is not checked against `model.json`.** The gate checks
  statements about the names `model.json` lists, and holds each name to the module `Model`.
  It does not check that a question's predicate asks what its sentence asks, that a switch's
  machine is the full machine with that one rule or assumption removed, or that the full
  machine has every rule and assumption in place. `Model.lean` is a written file, and Lean
  elaborates it with every name and instance in scope, so its text can read as one thing and
  mean another. Each of these was tried, and the evidence gate was green
  (`tests/lean/cheats/evidence.test.ts`, the known limits):
  - inside `namespace Model`, `def Impl.Rule.dedupe : Impl.Rule := Impl.Rule.pressOnly`, so
    that the text `Impl.Rule.dedupe` in `Model.lean` names the new constant and the machine
    without dedupe is the machine without pressOnly. The scan refuses `open … renaming`,
    which does the same, and nothing refuses the shadowing definition;
  - `local instance : OfNat Nat 2 := ⟨3⟩` above the question, so that `s.rings ≥ 2` means
    three rings;
  - the predicates of two questions swapped in `model.json`, with the certificates swapped to
    match.

  The report names the Lean constant beside every sentence and lists this under "What was not
  checked". The control is a person reading `Model.lean` with `model.json` beside it. No
  check was added: a deny-list of spellings (an instance, a shadowing name) would leave the
  others open, and the predicate itself can say anything.
- **A refused certificate names the theorem, or the chunk, and not the row.**
- **One switch at a time.** Removing two switches together is not asked.
- **Writing is not atomic.** When an answer is refused, `evidence.ts` writes nothing. A
  failure of the file system half way ends in `EVIDENCE incomplete` and can leave new
  certificates beside an old `evidence.json`. The evidence gate judges the certificate
  files that are there, whatever `evidence.json` says.
- **Not run:** Linux, and any model above the sizes named here.

## Running the tools

From `workspace/`:

```sh
node .claude/factory/bin/ask.ts bell --question Q1
node .claude/factory/bin/ask.ts bell --question Q1 --without dedupe
make evidence COMPONENT=bell
make factory-evidence-gate COMPONENT=bell
```

`ask.ts` on the sample prints:

```
Question Q1: Can the bell ring twice?
Machine: Model.without_dedupe, the model without the rule "dedupe": The bell rings only if it has not rung yet.
Answer: yes, in the model.
Evidence: the shortest order of events the tool found, 2 events from the start state { memory := false, rings := 0, arrived := false, pressed := false }:
  1. Model.Event.press leads to { memory := true, rings := 1, arrived := true, pressed := true }
  2. Model.Event.press leads to { memory := true, rings := 2, arrived := true, pressed := true }
Bounds of the model (model.json), part of every answer:
  - One bell, one button and one wire.
  - Rings are counted up to two.
This is the search tool's claim. It counts once the evidence gate has had Lean check its certificate.
```

`make evidence` runs `evidence.ts` and then writes `lakefile.toml` again, because the
certificate modules changed. `evidence.ts` prints one `claims no …` or `claims yes …` line
per answer, never more than a claim.

| Tool | Exit 0 | Exit 1 | Exit 2 |
| :-- | :-- | :-- | :-- |
| `ask.ts` | an answer was printed | the model is broken, the search stopped at its limit, or the evidence failed the tool's own check | usage; no such component, question or switch; a component without a model |
| `evidence.ts` | every certificate and `evidence.json` were written | nothing was written because the model is broken or an answer was refused; or a file could not be written | usage; no such component; a component without a model |

### In a temporary components folder

A component that is being built elsewhere and moved into `components/` afterwards needs one
thing for these two tools: its `tools/model.ts` imports the kit by
`../../../.claude/factory/src/evidence/model.ts`, so the folder must be `<x>/components`
with `<x>/.claude` a link to the workspace's `.claude`. Without the link:

```
FAIL model tools/model.ts could not be loaded: Cannot find module '<x>/.claude/factory/src/evidence/model.ts' imported from ./tools/model.ts
```

The gates, `check-spec.ts`, `read-back.ts`, `freeze.ts`, `lakefile.ts` and `build.ts` need
no link.
