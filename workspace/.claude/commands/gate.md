---
description: Explain a red verdict of a gate - which check failed first, what that check means, and who acts next, the writer or the person
argument-hint: <component>
---

# Gate — explain a red verdict

A gate printed `VERDICT red`. This command finds the first failing check, says in plain words
what it means, and names who acts next. It changes no file and never turns a red into anything
else.

**Steps of `FACTORY.md`: none.** It explains the verdict of step 9, 11 or 13, which `/prove`,
`/understand` and `/connect` run.

## Arguments

`$ARGUMENTS` is the component. With none, ask. If the conversation holds the lines of a red
verdict for it, explain those. Otherwise start a `factory-gate` with
`The goal to run: make factory-proof-gate COMPONENT=<component>`, and when that is green and the
component has a `model.json`, another with
`The goal to run: make factory-evidence-gate COMPONENT=<component>`; when the component has a
`connect/observed.json`, one with `The goal to run: make factory-connect-gate COMPONENT=<component>`.

## Who decides what

- **The person decides** whenever the first failing check names what no agent may touch: a frozen
  file, a sentence, a record, the kit, the toolchain, or a goal false as written.
- **Lean and the gate decide** the verdict: same files, same verdict. Nothing here weighs it or
  explains it away.
- You read the lines and say who acts next. You repair nothing.

## Steps

1. **Find the first failing check.** The gate prints `ok <id> <detail>` or `FAIL <id> <detail>`
   per check, in a fixed order, then the verdict and `verdict file: <path>`. Quote the first line
   that starts with `FAIL`, word for word, and list the later ones after it: they often follow
   from it. A detail `not run: <checks> failed` names the checks to read instead; one that starts
   with `not established: the check <id> failed` says that no goal counts as proven while that
   check fails. No `VERDICT` line is not a red: the gate could not run; say what stopped it.
2. **Say what the check means and who acts next**, from the tables below.
3. **Send it on.** **A failed proof goes back to the writer.** Start a `factory-writer` with the
   component, the task that owns the failing file, and the gate's lines word for word;
   `/prove <component>` and `/understand <component>` run that loop. What only the person can
   settle goes to the person in plain words, with what each choice costs; a changed goal costs a
   thaw, a new read-back and a new freeze. Never re-run a gate hoping for another answer, except
   after `frozen-after`, where files were changing. A `frozen` failure means a change got past the
   guard: tell the person, and do not hide it by restoring the file yourself.

## The checks, in the order the gate runs them

| Check | A failure means | Who acts next |
| :-- | :-- | :-- |
| `toolchain` | the Lean on this machine is not the pinned 4.36.0, or the workspace's `lean-toolchain` was changed | the person: the installation is repaired through elan; the pin itself is not edited |
| `kit` | a file of the kit's Lean library or of its auditor differs from `kit.sha256` | the person: the change is undone, or reviewed and then recorded with `make kit-freeze` |
| `layout` | the folder holds something it may not (`lakefile.lean`, a `lean-toolchain`, a symlink, a stray file, a certificate no question asks for), or `lakefile.toml` is missing or differs from the generated text | the writer: remove its own stray file; `make lakefile COMPONENT=<component>`; for a stray certificate `make evidence COMPONENT=<component>` |
| `manifest` | `factory.json`, `wrong.json` or `model.json` does not parse strictly, or the evidence gate finds no `model.json` | the writer for `wrong.json` and `model.json`; the person for the frozen `factory.json` |
| `frozen` | a frozen file no longer has the hash it was approved with, or `frozen.sha256` does not list what `factory.json` says | the person: the file is restored, or the goal is thawed, changed, read back and frozen again |
| `approval` | `approval.json` is missing, does not parse strictly or does not match `frozen.sha256`: nobody approved these files as they are; or its behaviour rows, taken at their word, do not clear every goal (a row unanswered, a disagreement with Lean nobody chose about, a goal with no row it forbids or no allowed near miss); or it was written before rows existed | the person: `/freeze <component>`, after a thaw when the component counts as frozen |
| `sentences` | `goals.md` or `world.md` no longer says, word for word, what the `Goal N:` and `Assumption:` lines of `Spec.lean` say | the person: all three files are frozen |
| `scan` | a Lean file holds a banned construct, such as `sorry`, an axiom or `native_decide` | the writer: remove it, never reword around it; in a frozen file, the person |
| `table` | `connect/table.json` exists and `Table.lean` is not byte for byte what it generates, or one of the two is missing | the writer: `node factory/bin/connect.ts table <component>` |
| `observed` | connect gate only: `connect/observed.json` is not the harness's byte form, `Observed.lean` is not what it generates, production's step threw on a row, or the abstraction the harness ran is not the one `connect/alpha.sha256` approves, or `factory.json` does not freeze that file | the writer for a stale `Observed.lean`: `node factory/bin/connect.ts observed <component>`; the person for an abstraction that changed, a file not written by the harness, or a partial step, which is a finding about production |
| `build` | Lean did not compile a file in the gate's own fresh build tree, or the folder holds no Lean file for this gate | the writer: the first error in the detail, by file, line and column |
| `audit` | the auditor could not be run as the gate expects; a failing check of the auditor has a line of its own, see the next table | the person: the fault is in the kit or the machine, not in a proof |
| `kernel` | the kernel re-check rejected a module that the build accepted | the writer: the proof was accepted without the kernel checking it, and it is written again |
| `kernel-independent` | with `PARANOID=1` only: an independent kernel or, on x86-64 Linux, Doppio rejected the component, or gave no answer | the writer for a rejected proof, and tell the person; the person when a kernel or Doppio could not run, declined, or made no claim, because the fault may then be Doppio's own limit and not the proof's |
| `frozen-after` | a file the gate read changed, came or went while the gate was running | you: make sure no agent is working on the component and run the gate once more; if it repeats, the person |
| `goals` | a goal is `unproven`, `false as written`, or `refuted for this implementation`; the proof gate is red unless every goal is proven | the writer for an unproven goal and for a goal refuted for this implementation (the implementation is fixed); the person for a goal that is false as written |
| `wrong-versions` | a wrong version is not proven wrong, or a goal is broken by no wrong version | the writer; if no realistic mistake breaks the goal, the breaker and then the person |
| `rows` | a row the person answered before the freeze is no longer decided by Lean as it was answered (its `obligation:row:<k>` failed: a goal changed after the freeze, or `Check.lean` changed under it), a goal's check is not tied to its goal (`obligation:decides:<n>`), the rows that still hold no longer clear a goal, or a flag a row shows is not a field of Spec's `World` | the writer when `Check.lean` broke a row or a tie; the person when a goal changed after the freeze: a thaw, the rows asked again, a new freeze |
| `answers` | an answer is `unchecked`: Lean accepted neither a "no" nor a "yes" certificate for a question | the writer: the tool or `Model.lean` is repaired, and `make evidence COMPONENT=<component>` runs again |
| `observed-goals` | a goal does not hold for production's step as observed: it is `unproven`, or `broken`, which means Lean checked a history on which production's observed step breaks it | the writer for an unproven goal; the person for a broken one: a finding about production, which production's code answers, never the goal |

Without `PARANOID=1` the line reads `ok kernel-independent skipped (standard level)`. That is not
a failure; it says which level the verdict has.

## The auditor's lines, between `audit` and `kernel`

| Check | A failure means | Who acts next |
| :-- | :-- | :-- |
| `request` | the auditor could not read what the gate asked of it | the person: a fault of the kit |
| `load` | the compiled modules could not be loaded as data | the person: a fault of the kit or the build |
| `obligation:<id>` | the theorem is missing, is not a theorem, does not have exactly the expected type, or rests on an axiom outside `propext`, `Classical.choice` and `Quot.sound` | the writer |
| `spec:<constant>` | a constant the goals are stated with, or a call or an answer a frozen row names, is not declared in a frozen file, or depends on something outside the frozen files, the kit and the toolchain | the person: the fault is in what was frozen |
| `declared:<constant>` | a constant that `model.json` names is not declared in `Model.lean`, or `Observed.handler` is not declared in `Observed.lean` | the writer; for `Observed.handler`, the generator: `node factory/bin/connect.ts observed <component>` |
| `conjunction` | `Spec.Goals` is not exactly the goals joined by "and", in order | the person: `Spec.lean` is frozen |
| `doc:<constant>` | the sentence stored with the compiled declaration is not, word for word, the keyword line of `Spec.lean` | the person |
| `imports` | a module imports something outside the component, the kit, `Init` and `Std`; the bridge imports the implementation; `Check` reaches anything but `Spec`, or the gate's `Rows` anything but `Spec` and `Check` | the writer |
| `closed-world` | a module was loaded that the gate did not list | the writer: remove the import or the file |
| `replay` | a constant does not pass the kernel when it is checked again | the writer: the proof is written again |
| `flags` | a written file declares an axiom, or something `unsafe`, `partial` or `opaque`, or replaces compiled code with `implemented_by` or `extern` | the writer |
| `tables` | a written file brings a macro, new syntax, an elaborator, an initializer or the like | the writer |

- The ids of `obligation:<id>` are `top`, `goal:<n>`, `goal-false:<n>`,
  `goal-refuted:<n>`, `bridge`, `wrong:<name>`, `decides:<n>` and `row:<k>`
  for the proof gate,
  `answer-no:<question>:<switch or all>` and
  `answer-yes:<question>:<switch or all>` for the evidence gate, and
  `observed:goal:<n>` and `observed:goal-broken:<n>` for the connect gate.
- **A line `ok obligation-absent:<id> …` is not a failure and not a proof.**
  It says that an optional theorem is not declared: no `goal-false` theorem
  for a goal, one of the two answers of a question, or no `goal-broken`
  theorem about the observed step.
- A failing `obligation:goal:<n>` beside a passing `obligation:goal-false:<n>`
  is a goal that Lean proved false as written. That one is the person's.
- A failing `obligation:goal:<n>` beside a passing `obligation:goal-refuted:<n>`
  is a goal this implementation breaks on a history Lean checked
  (`Verdict.goal<N>_refuted`, from the probe): the writer fixes `Impl.lean`.
- `obligation:decides:<n>` is `Check.goal<N>`: goal N decided one history at a
  time by `Check.ok<N>`. `obligation:row:<k>` is `Rows.row_<k>`, which the gate
  renders from `approval.json` into its own tree: row k is forbidden by its goal,
  or allowed up to the bound, as the person answered at the freeze. A goal
  approved without rows has neither. These lines fail together with `rows`.
- A failing `obligation:observed:goal:<n>` beside a passing
  `obligation:observed:goal-broken:<n>` is a goal that production's observed
  step breaks. That one is the person's too.

The gate catches mistakes and shortcuts. It is not a sandbox against a determined attacker.
