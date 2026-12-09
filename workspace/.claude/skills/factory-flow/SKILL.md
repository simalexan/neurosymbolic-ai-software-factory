---
name: factory-flow
description: Reference for the main session of the Lean-gated factory - what each line of the kit's tools means and who acts on it, how to start the four agents, the person's own steps (the freeze, every resolution, every answer to a row of behaviour), asking rows blind, the three loop-backs, changing a frozen goal, and the words to use. Read it when a tool's line, a prompt or a step of a command is unclear.
user-invocable: false
---

# The factory's flow, for the main session

The commands are the steps, and the tools say what comes next. You start agents, carry lines
between them and the person word for word, and run what a tool tells the main session to run.
Whether work is done is the gate's line; what must be true is the person's word.

## Reading a tool's line

| A line that starts with | Printed by | What it means |
| :-- | :-- | :-- |
| `ok <id> <detail>` | every check | it passed |
| `FAIL <id> <detail>` | the gate, `make build`, `make check-spec`, `connect.ts`, `ask.ts`, `evidence.ts` | it failed; the detail names file, line and column. The first `FAIL` line is the one to act on: later ones often follow from it |
| `VERDICT green`, `VERDICT red` | the three gate goals, then `verdict file: <path>` | the verdict. No other line is one: not an exit code, not a verdict file, not an agent's word |
| `ok observe `, `OBSERVE refused (` | `observe.ts`, the production harness | it wrote `connect/observed.json`, at the commit it names or `with no commit recorded`; or the abstraction hides state or the step is not deterministic, and nothing was written: a finding for the person |
| `OBSERVED-RERUN pass`, `OBSERVED-RERUN fail` | `make observed-rerun`, `make report`, the component gates, the final gate | whether the harness, run again, writes `connect/observed.json` byte for byte. A connect verdict says something about production only beside a pass |
| `BLOCKED <id> <detail>; next: the …` | `read-back.ts status`, `freeze.ts`, `rows.ts check` | approval is blocked until the one named acts |
| `REFUSED <what> <fact>; next: the …` | `read-back.ts`, `freeze.ts`, `new-component.ts`, `rows.ts`, `probe.ts` | nothing was written; the one named acts |
| `note goal <N> …` | `read-back.ts status`, `rows.ts generate`, `probe.ts` | information: a reading of a goal factory.json does not list, or a goal with no check in `Check.lean`, which no row and no probe covers |
| `BUILD ok`, `BUILD failed`, `BUILD not started: …` | `make build` | whether the component compiles. Never a verdict |
| `CHECK-SPEC pass`, `CHECK-SPEC fail (` | `make check-spec` | the grammar of `Spec.lean` and the sentences word for word |
| `READ-BACK clear: nothing blocks approval`, `READ-BACK blocked (` | `read-back.ts status` | whether `/freeze` may ask the person |
| `ROWS generated for ` | `rows.ts generate` | rows to ask were added, unanswered; no verdict is printed or written before every row is answered |
| `ask row <k>: …`, `ASK ` | `rows.ts ask` | one question per unanswered row, and nothing else: show the person exactly that |
| `ok row <k> …`, `ROWS clear: `, `ROWS blocked (` | `rows.ts check`, `freeze.ts` | each answered row with Lean's verdict and how Lean came to it, compared by the tool; whether the rows clear every goal |
| `PROBE ` | `probe.ts` | counterexamples Lean checked, each with its proof; "no counterexample up to k calls" is the tool's claim, never evidence |
| `FROZEN `, `NOT FROZEN ` | `freeze.ts` | whether the goal files were frozen |
| `EVIDENCE written for `, `EVIDENCE not written: ` | `make evidence` | the search tool's claims, before Lean checked them |
| `REPORT clean`, `REPORT not clean`, `not clean: ` | `make report` | what the report says; it is written either way |
| `CONTRACTS pass (`, `CONTRACTS fail (` | `connect.ts contracts` | whether each assumption has a contract test file |
| `COMPONENT GATES green:`, `COMPONENT GATES red:` | `make factory-component-gates` | the closing line of the gates at the paranoid level for every frozen component, with the observed re-run where there is an observed step. The one goal for all components a gate agent may run |
| `FINAL GATE green:`, `FINAL GATE red:` | `make factory-final-gate` | the closing line of the final gate, which CI and the person run, never an agent: it takes about ten minutes, and one Bash command stops at ten |

A gate's `FAIL` line names its check and not who acts; `/gate` has a table of every check with who
acts next. A gate goal with no `VERDICT` line could not run: that is neither green nor red.

## Who acts next

Every `BLOCKED` and `REFUSED` line ends with `; next: the writer …`, `; next: the main session …`
or `; next: the person …`.

- **The writer**: start a `factory-writer` with `Component: <component>`, the `Task:` that owns
  the file, and the line, word for word. Then run the checks the command names.
- **The main session**: you. Do what the line says.
- **The person**: ask with AskUserQuestion. Show what the line is about, in plain words and in
  full: the sentence, the reading, the finding. Run what they decide, in their words. Never pick
  for them; with nobody to ask, stop and list the lines.

## Starting the agents

| Agent | Its whole prompt | Never |
| :-- | :-- | :-- |
| `factory-writer` | `Component: <component>`, `Task: <task>`, then the lines to repair | two at once on one component, or beside a gate agent |
| `factory-reader` | the one line `Bundle: <path>` that `make read-back` printed | anything else: no sentence, no word on what the component is for, no earlier reading. A second message, or a reader used again after `Spec.lean` changed |
| `factory-breaker` | `Component: <component>`, then each lead word for word | it records nothing; you record its findings |
| `factory-gate` | `The goal to run: <make line>` | beside a writer: a file that changes while the gate runs fails `frozen-after` |

An agent's answer is not a pass. Quote its `verdictLine` or `verdict`, never your summary of it.

## The person's own steps

`make freeze`, `node .claude/factory/bin/freeze.ts <component> --thaw --approved-by <name>`, every
`read-back.ts resolve`, and every `rows.ts answer`, `rows.ts add` and `rows.ts resolve` record a
decision of the person under the name they give. The guard asks the person to confirm each, and
refuses `rows.ts` to every agent. In a session that skips permission prompts the guard refuses
them: the person then runs the line in a terminal of their own, in `workspace/`. A draft that no
person approved says so in its name, `--by "draft, no person approved it"`, and with `--draft` on
each answer and choice; the freeze takes such answers only with `DRAFT=1`.

**A row is asked blind.** Ask each `ask row <k>: …` line with AskUserQuestion, its words and the
two answers `allowed` and `forbidden`, and nothing more: no verdict, no reason, no goal number, no
guess. Nothing the tools write before the last answer shows a verdict either. Lean's verdict comes
with `rows.ts check`, once every row is answered, and only then is it shown.

The production harness, `node .claude/factory/bin/observe.ts <component>` and
`make observed-rerun COMPONENT=<component>`, runs production's own code: the guard asks the person
before each and refuses both to every agent. The approval of its abstraction is the freeze of
`connect/alpha.sha256`, with the goals.

## The three loop-backs

1. **A failed proof goes back to the writer**, with the gate's lines word for word, and the gate
   runs again. After three rounds on the same failing check, stop and tell the person.
2. **A reading or a row that differs goes back to the Lean goals.** The person picks; the Lean or
   the sentence changes; a new bundle, a new reader, the breaker and the rows follow.
3. **A weak goal or a model gap found by the tools goes back to the person.** No agent settles it
   by changing a goal, a question or a bound until the answer looks right.

## Changing a frozen goal

A changed goal goes back to the person and is frozen again; a typo in a goal is a changed goal.

1. The thaw, which the person confirms:
   `node .claude/factory/bin/freeze.ts <component> --thaw --approved-by <name>`. It prints
   `THAWED <component> by <name>: removed frozen.sha256 and approval.json. The goals are open again.`
   Both gates are red at `frozen` and `approval` until the next freeze.
2. `/goals <component>` for a sentence, `/spec <component>` for the Lean: a new read-back, the
   breaker and the rows again (the answers given stay; Lean decides them against the new goals).
3. `/freeze <component>`.
4. `/prove <component>` and `/understand <component>` again: every proof, wrong version and
   certificate was about the old goals.

Never thaw to make a proof easier.

## The words

- Proven means the Lean version: Lean checked the Lean files, not the production code. With an
  observed step a goal "holds for production's step as observed" at the commit the file names, or
  with no commit recorded, checked by Lean; never "production is proven".
- Say "holds in the model" and "checked by Lean". Never `verified system`; `guaranteed` only in
  a sentence that also says "in the model". `make claims` checks both spellings.
- Use the status words as printed: proven, false as written, refuted for this implementation,
  unproven; proven wrong; green, red; no, yes, unchecked; clean, not clean; standard, paranoid.
  Never round up.
- A row is "forbidden by goal N" (a theorem) or "allowed up to n calls" (checked only that far).
  An answer marked as an agent's draft was not given by a person; a goal approved without rows
  was cleared by that choice alone.
- A bounded model says so whenever an answer is quoted. A rule that holds up nothing is a finding,
  not a failure. A draft is not an approval.

## The transient directory

`<transient>` is `FACTORY_TRANSIENT_DIR` when it is an absolute path, `/tmp/lean-factory` otherwise.
It holds `readback/<component>/` (the reader's bundle, the only place the reader may read),
`readings/<component>/` (the reader's answer and the readings `save` writes), `breaker/<component>/`,
`verdicts/` and `build/` (the scratch trees of the gate, `make build`, `rows.ts` and `probe.ts`,
removed when each ends). No verdict of a row is written there. Nothing there is trusted.
