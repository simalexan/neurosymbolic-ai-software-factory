# Templates: the files of a component

`make new COMPONENT=<name>` creates `components/<name>/` with two empty files, `goals.md` and
`world.md`. They are the person's, and `/goals <name>` fills them. Nothing else is created. Every
other file is written by a writer agent or by a tool at its own step, and a placeholder in its
place would pass for work that nobody did. Until those files exist, `make check-spec` and the
gates refuse the folder and name what is missing.

This folder holds the shape of every file a writer produces. Together the files are one complete
placeholder component: a bell, a button and a wire that repeats itself. No tool copies them.
**Read the template, write the component's own file after it, replace every declaration, and keep
what the last column lists.**

| Template         | Written at                   | Keep                                                                                                                                         |
| :--------------- | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `Spec.lean`      | step 3, task `spec`          | `namespace Spec`; `Handler`; `GoalN`; `Goals` as `Goal1 h ∧ Goal2 h ∧ …`; with sub-goals `SubN`, `SubGoals`, `Bridge`; the four comment openings |
| `factory.json`   | step 3, task `spec`          | every key, none more; `component` is the folder's name; `frozen` lists at least the four files shown                                         |
| `Check.lean`     | step 4, task `spec`          | `Check.World` with a field `calls` and one flag per field of `Spec.World` the goals read; `Check.allowed`; per goal that fits, `Check.ok<N>` and `theorem Check.goal<N>`; `allCalls`, `allResponses`, `allResponses_complete`, `worlds`, `worlds_complete`, `machine` |
| `Bridge.lean`    | step 6, task `bridge`        | `theorem Bridge.holds : Spec.Bridge`; it imports `Spec` only and names no implementation                                                     |
| `Impl.lean`      | step 7, task `implementation` | `def Impl.handler : Spec.Handler`; rules that can be switched off as `Impl.Rule` and `Impl.handlerWithout`                                   |
| `Proofs.lean`    | step 7, task `implementation` | `theorem Proofs.subN : Spec.SubN Impl.handler`, one per sub-goal                                                                             |
| `Verdict.lean`   | step 7, task `implementation` | `theorem Verdict.goals_hold : Spec.Goals Impl.handler`; `theorem Verdict.goalN : Spec.GoalN Impl.handler`, one per goal                      |
| `Wrong.lean`     | step 8, task `wrong-versions` | `def Wrong.<name> : Spec.Handler`; `theorem Wrong.<name>_breaks_goalN : ¬ Spec.GoalN Wrong.<name>`, from one concrete history                |
| `wrong.json`     | step 8, task `wrong-versions` | one entry per wrong version, with these five keys                                                                                            |
| `Model.lean`     | step 10, task `model`        | `Model.State`, `Model.Event`, `Model.machine`, one `Model.without_<switch>` per switch, one `abbrev Model.<Q>` per question, all in this file |
| `model.json`     | step 10, task `model`        | every key, none more; the constants it names are the ones `Model.lean` declares                                                              |
| `tools/model.ts` | step 10, task `model`        | the import line as written; the eight keys of the definition; the switch ids and question ids of `model.json`                                |

The other files of a component are not written by hand and have no template:

- `lakefile.toml`: `make lakefile COMPONENT=<name>`, again whenever a Lean file is added or removed.
- `readback.json`, `rows.json`, `frozen.sha256`, `approval.json`: `read-back.ts`, `rows.ts` and
  `freeze.ts` (steps 4 and 5).
- `Certs/*.lean`, `evidence.json`: `make evidence COMPONENT=<name>` (steps 10 and 11).
- `Table.lean`: `node .claude/factory/bin/connect.ts table <name>`, from `connect/table.json` (step 13).
- `REPORT.md`: `make report COMPONENT=<name>` (step 15).

## What the shapes respect

**The four comment openings of `Spec.lean`.** Each is one physical line, with exactly one space
inside the delimiters, directly above its declaration:

```
/-- Goal N: <sentence> -/        above   def GoalN (h : Handler) : Prop :=
/-- Sub-goal N: <sentence> -/    above   def SubN (h : Handler) : Prop :=
/-- Assumption: <sentence> -/    above a structure field, an inductive constructor or a def
/-- Bound: <sentence> -/         above a declaration that limits what the goals speak about
```

- N runs 1, 2, 3 with no gaps. The four keywords appear nowhere else in the file, not even in a
  comment.
- Every line `N. <sentence>` of `goals.md` is one `Goal N:` line, word for word. Every line
  `- <sentence>` of `world.md` is exactly one `Assumption:` line, and the reverse.
- An assumption is never a Lean axiom. It is a field of a structure, a constructor, or a named
  hypothesis of the goals.
- No statement constant takes an implicit, instance or universe argument: the auditor rebuilds
  each expected type from names alone.

**The scan.** It reads every Lean file by its place: `Spec.lean` as the goals file, `Certs/*.lean`
as generated, everything else as written. In a written file it refuses, among others, `sorry`,
`admit`, `axiom`, `unsafe`, `partial`, `opaque`, `noncomputable`, `macro`, `syntax`, `notation`,
`elab`, `variable`, `universe`, every `#` command, `native_decide`, `bv_decide`, every
`set_option` except `set_option autoImplicit false` and four numeric limits, and a declaration
under the names `Spec` or `Factory`. `node .claude/factory/bin/scan.ts <file>` says what it
refuses and what to write instead.

**The audit.** It compares each compiled statement with the expected expression exactly. So a
`Verdict` or `Wrong` theorem is stated with the `Spec` constant applied to the implementation
constant, and with `¬`, as the templates do. Lean accepts `→ False`, an alias or a term written
out in their place, and the audit refuses each of them. `Check.goal<N>` is stated with
`Factory.Decides` and the twelve names the template uses, word for word.

**The checks of `Check.lean`.** Each `ok<N>` looks at one history only: the world's flags and the
answers the implementation gave to the world's calls, oldest first. `goal<N>` proves that the goal
holds exactly when every world `allowed` admits passes `ok<N>`, which is what lets Lean decide a
row of behaviour and the probe refute a goal from one history. A goal that reads a view of the
memory other than the answers, compares two histories, speaks of what must happen eventually, or
ranges over unbounded data in the world does not fit: it gets no `ok<N>` and no `goal<N>`, and the
person approves it without rows. Each flag of `Check.World` is named after the field of
`Spec.World` it stands for, because the person reads the flag's name in every row; the rows tools
and the gate refuse another name. Every type a row shows is an enumeration without data, with
`deriving DecidableEq, Repr`.

**The model.**

- States and events are enumerations and small records of enumerations, `Bool` and `Nat`,
  `deriving DecidableEq`. No `String`, function, proof, `Array` or `HashMap`.
- `step` is total and recurses structurally or not at all.
- A question is an `abbrev`, not a `def`, so that Lean finds the instance that decides it.
- Everything `model.json` names is declared in `Model.lean`; the evidence gate checks that.
- The template builds its machine from `Impl.handlerWithout`, so the code the proofs are about is
  the code the answers are about. A model that restates the code is a second copy: say so in
  `bounds`.
- `tools/model.ts` is the search tool's copy of the step. It is never trusted: Lean checks every
  row and every trace against the step of `Model.lean`.
- **In the placeholder, the assumption `genuine` holds up no answer.** That is left in on purpose,
  so that a report shows what such a finding looks like. In a real component a switch that holds
  up nothing goes back to the person: it is dead code, a sign of a weak goal, or a gap in the
  model of the outside world.

## How the templates are held to this

- `tests/scaffold/templates.test.ts` (fast): the folder holds exactly the files of the table; put
  together as a component they pass `check-spec` and the scan, and the search tool answers every
  question of the model.
- `tests/lean/build/templates.test.ts` (runs Lean): the same component, frozen as a draft through
  `read-back.ts`, `rows.ts` (its rows answered as an agent's draft) and `freeze.ts`, is green on
  the proof gate and on the evidence gate at the standard level, and red once its implementation
  is broken.

A green template says that the shape is accepted. It says nothing about a component written
after it.
