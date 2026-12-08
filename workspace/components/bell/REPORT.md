# Report: component `bell`

This report repeats what the gates decided and what the component's own files say. It runs no Lean and no gate, and it decides nothing. Proven means the Lean version: Lean checked the Lean files of this component, not the code that runs in production.

## Verdicts

- Proof gate: **green**. Level: standard (the independent kernels did not run). Lean `4.36.0`. 69 checks, none failed. Inputs `e6447adb648ea325407bd5af1584b6d0715cfd70aca5b000801894ded5d31ff8`.
- Evidence gate: **green**. Level: standard (the independent kernels did not run). Lean `4.36.0`. 55 checks, none failed. Inputs `2c4bae6f37d201e9bc1ea458df70a46064ef47198a4233fdf586964498367c64`.
- Connect gate: **green**. Level: standard (the independent kernels did not run). Lean `4.36.0`. 40 checks, none failed. Inputs `08d5b5bcefb69041ca7ae7034f45b4a4f1fc5b09794e6546c2d0d028e2b06dc4`.

A verdict file is taken to be what the gate wrote. This report did not run a gate, and it did not check that the files are still the ones a verdict was computed from: run the gate again and compare the inputs value.

## Goals

Each goal is the person's sentence above its Lean statement. Proven means the Lean version: Lean accepted a proof that the Lean implementation meets the Lean statement.

The component holds `frozen.sha256` and `approval.json`. The proof gate's `approval` check reads `approved by sample draft, no person approved it: 2 goals, 5 frozen files, 14 behaviour rows answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's)`. The freeze tool records the name it is given, so that line shows what was recorded, not that a person was asked. This report read neither file; whether the goal files are unchanged since is the proof gate's frozen check.

- Goal 1: **proven**. `The bell rings exactly once if a press arrives, however many times the press arrives and whatever else arrives.`
  - Lean statement `Spec.Goal1`, theorem `Verdict.goal1`.
  - Proven to be broken by the wrong version `noDedupe`.
- Goal 2: **proven**. `The bell never rings if the button was never pressed.`
  - Lean statement `Spec.Goal2`, theorem `Verdict.goal2`.
  - Proven to be broken by the wrong version `ringsOnNoise`.

2 goals: 2 proven, 0 false as written, 0 unproven.

## Behaviour the person checked

Before the freeze, each goal was cleared through rows: concrete behaviours, a world, the calls in order and the answers, that were answered blind ("should this happen?") and compared with Lean by a tool, never by a model. The proof gate decided every frozen row again on this run, from the frozen goals.

- The gate's `rows` check passed: `14 of 14 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 4 forbidden by it, rows 9 and 5 on either side of its line; goal 2: 3 forbidden by it, rows 10 and 13 on either side of its line; answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's); the Lean was kept after a mismatch on rows 2, 3 (keep-lean by sample draft, no person chose it (an agent's draft))`
- "Forbidden by goal N" is a theorem: every implementation that gives that behaviour breaks goal N.
- "Allowed" is checked up to 4 calls only: some implementation that gives the behaviour meets every goal cleared through rows on every history of at most 4 calls. Longer histories are not checked.
- An answer or a choice marked as an agent's draft was not given by a person.
- Where the Lean was kept after a mismatch, the person saw Lean's verdict and chose it over their first answer; the sentence was not required to change.

## Wrong versions

Mistakes written on purpose. Each is meant to break one goal, shown by one concrete sequence of calls.

- `noDedupe`, meant to break goal 1: **proven wrong**. The mistake: `Forgets that the bell has already rung, so every press rings it again.`
- `ringsOnNoise`, meant to break goal 2: **proven wrong**. The mistake: `Rings for whatever arrives first, press or not.`

## Trust list

Every proof above rests on these assumptions about the outside world. Lean does not check them. A contract test checks one against the real service (step 14); this list shows whether a test file exists, never whether a test passed.

- `the runtime runs one call at a time, and each call reads and writes the memory in a single step.`
  - Declared at `Spec.Handler.step`, Spec.lean line 26.
  - Contract test: none.
- `the wire delivers calls in any order and any number of times.`
  - Declared at `Spec.World.calls`, Spec.lean line 42.
  - Contract test: none.
- `the wire delivers a press only if the button was really pressed.`
  - Declared at `Spec.World.genuine`, Spec.lean line 46.
  - Contract test: none.

Bounds written in `Spec.lean`. Each limits what the goals speak about:

- `The world holds one bell, one button and one wire.` (`Spec.World`, Spec.lean line 40)

## Answers in the model

What the model leaves out (its bounds):

- `One bell, one button and one wire.`
- `Rings are counted up to two.`

Each answer is about two Lean names of `Model.lean`: the question's predicate, and the machine `Model.machine`, which `model.json` names as the full machine. The sentence beside a predicate is the English of `model.json`; no tool compares the two (see what was not checked). Every answer holds in the model, within the bounds above.

- Question `Q1`, Lean predicate `Model.Q1`, the sentence `Can the bell ring twice?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q1` holds (theorem `Certs.Q1_all.answer_no` in `Certs/Q1_all.lean`).
- Question `Q2`, Lean predicate `Model.Q2`, the sentence `Can the bell ring before a press has arrived?`: **no**. Checked by Lean: no sequence of the events of `Model.machine` leads from its start state to a state where `Model.Q2` holds (theorem `Certs.Q2_all.answer_no` in `Certs/Q2_all.lean`).

## What holds up each answer

What the model leaves out (its bounds):

- `One bell, one button and one wire.`
- `Rings are counted up to two.`

`model.json` pairs each rule or assumption below with a Lean machine that is meant to be `Model.machine` without it. Every question was asked again of that machine, and its answer compared with the answer for `Model.machine`.

- Rule `dedupe`, Lean machine `Model.without_dedupe`, the sentence `The bell rings only if it has not rung yet.`
  - Holds up `Q1`: the answer for `Model.Q1` is no for `Model.machine` and yes for `Model.without_dedupe`.
- Rule `pressOnly`, Lean machine `Model.without_pressOnly`, the sentence `The bell rings only for a press.`
  - Holds up `Q2`: the answer for `Model.Q2` is no for `Model.machine` and yes for `Model.without_pressOnly`.
- Assumption `genuine`, Lean machine `Model.without_genuine`, the sentence `the wire delivers a press only if the button was really pressed.`
  - Holds up nothing: a finding for the person. Every question gets the same answer for `Model.without_genuine` as for `Model.machine`. This is about the model's answers only: whether a proof of a goal rests on this assumption is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).

## Production's step, as observed

What production's own decision code did when the harness ran it through the abstraction a person approves, and what Lean checked about that table. Lean checked a handler built from the observed table, not the code that runs in production.

The table `connect/observed.json`, written by the harness with no commit recorded (no repository around the adapter, or no commit yet): 2 abstract states, 2 calls, 4 rows. The abstraction: the adapter `components/bell/connect/production/alpha.ts`, which `connect/alpha.sha256` approves by its SHA-256 `06be30a9376e1e2c6bd0b926d29f63baf54a241d6c20bd34d6e9866c113cde58`; the harness ran one with SHA-256 `06be30a9376e1e2c6bd0b926d29f63baf54a241d6c20bd34d6e9866c113cde58`. The connect gate's `approval` check reads `approved by sample draft, no person approved it: 2 goals, 5 frozen files, 14 behaviour rows answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's)`; the freeze tool records the name it is given.

- Goal 1: **holds for production's step as observed with no commit recorded, checked by Lean** (theorem `ObservedProofs.goal1` states `Spec.Goal1 Observed.handler`).
- Goal 2: **holds for production's step as observed with no commit recorded, checked by Lean** (theorem `ObservedProofs.goal2` states `Spec.Goal2 Observed.handler`).

Re-run: the harness ran again for this report and wrote `connect/observed.json` byte for byte: `ok observed-rerun the harness with no commit recorded (no repository around the adapter, or no commit yet) writes connect/observed.json byte for byte`. No commit ties that run to a version of the code: it is the working tree as it was.

Tested, not proven:

- Each of the 2 abstract states was run from 2 production records, with each call's production messages (`press` from 2 and `noise` from 1), every step twice; every run of one abstract state and call gave the same next abstract state and response.
- Every history of up to 6 calls, from production's own initial record: 252 steps, each the step of the table.
- 4 histories named in the adapter (the wrong versions' and the certificates' histories, which Lean checked against the Lean side), replayed the same way.

Not checked:

- Production records that the abstraction maps to these states and the harness never ran: whatever the abstraction hides, beyond the records and histories above.
- The code around the step: reading the input, storing the record, acting on the response.
- The harness itself, and that the adapter calls production's own step and not a copy.
- Whether the abstraction says what the person who approved it thinks it says.
- Which version of the code was observed: no commit was recorded, so nothing ties the table to one.

## What was not checked

Proven means the Lean version. The list below is what the words above do not cover.

- The production code beyond its observed step. Lean checked the Lean files of this component, the handler generated from the observed table among them, and nothing else. Its observed step is tied: Lean checked the goals for a handler built from what production's own step did in the harness, within what the section "Production's step, as observed" lists as tested and as not checked.
- The assumption `the runtime runs one call at a time, and each call reads and writes the memory in a single step.`: no contract test exists for it, so it rests on trust alone.
- The assumption `the wire delivers calls in any order and any number of times.`: no contract test exists for it, so it rests on trust alone.
- The assumption `the wire delivers a press only if the button was really pressed.`: no contract test exists for it, so it rests on trust alone.
- Whether the trust list is complete. It holds the lines marked `Assumption:` in `Spec.lean`; nothing checks that every hypothesis of a goal carries such a line.
- Whether each Lean statement means what its sentence says. That is for the person to approve at step 5, after the read-back; no tool decides it.
- Anything outside the bounds of the model. Every answer above holds in the model, within the bounds listed with it.
- Whether the Lean names of the model mean what `model.json` says of them: that each question's predicate asks what its sentence asks, that each switch's machine is `Model.machine` with that one rule or assumption removed, and that `Model.machine` has every rule and assumption in place. No tool compares a sentence with its Lean name: that is a person's reading of `Model.lean`.
- The independent kernels, for the proof gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.
- The independent kernels, for the evidence gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.
- The independent kernels, for the connect gate: its verdict is of the standard level. Run the gate with PARANOID=1 to add them.
- Whether the files changed after the verdict files were written. This report reads verdict files; it runs no gate.
