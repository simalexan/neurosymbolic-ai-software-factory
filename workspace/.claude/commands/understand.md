---
description: Build the model and the search tool of a component, have Lean check every answer, and map which rule or assumption holds up each answer
argument-hint: <component>
---

# Understand — ask the domain's questions, and have Lean check the answers

A small deterministic tool answers questions such as "can an order be fulfilled twice?", with
evidence that Lean checks. Then one rule or assumption is removed at a time, to see what each
holds up.

**Steps of `FACTORY.md`: 10, 11, 12.**

## Arguments

`$ARGUMENTS` is the component. With none, ask. Without `frozen.sha256` in its folder, stop and
suggest `/freeze <component>`.

## Who decides what

- **The person decides** which questions matter, which bounds of the model they accept, and what
  a rule or assumption that holds up nothing means: dead code, a weak goal, or a gap in the model
  of the outside world.
- **Lean and the gate decide** every answer: `make factory-evidence-gate` prints `VERDICT green`
  only when Lean accepted a certificate for every question, for the full machine and for each
  machine with one switch removed. The search tool only claims.
- You never quote an answer of the tool as checked, and never decide that an idle rule is fine.

## Steps

1. **Collect, with the person**, in rounds of AskUserQuestion, and write nothing before they
   confirm: the questions (each asks whether a bad state can be reached; one per goal, then what
   people ask in an incident), the bounds (what the model leaves out to stay small, one plain
   sentence each), and the switches (each rule of the implementation and each assumption the
   model can remove on its own).
2. **The model and the tool.** Start a `factory-writer` with the questions, bounds and switches
   word for word:

   ```
   Component: <component>
   Task: model
   ```

   To look at one answer and its evidence, `node .claude/factory/bin/ask.ts <component> --question <id>`,
   with `--without <switch>` for one switch removed. It prints `Answer: no, in the model.` or
   `Answer: yes, in the model.` and says in its last line that this is the tool's claim.
3. **The evidence.**

   ```
   make evidence COMPONENT=<component>
   ```

   It ends in `EVIDENCE written for <component>: …`, or in `EVIDENCE not written: …` after a
   `FAIL` line, which goes back to the writer word for word.
4. **Lean checks every answer.** Start a `factory-gate`:

   ```
   The goal to run: make factory-evidence-gate COMPONENT=<component>
   ```

   The answers are checked only at `VERDICT green`. On `VERDICT red` the tool and `Model.lean`
   disagree or a certificate is stale: the writer repairs the tool or the model with the gate's
   lines, word for word, and step 3 runs again. Never repair a certificate.
5. **The map.** Run it yourself, in the foreground, with the Bash timeout `600000`:

   ```
   make report COMPONENT=<component>
   ```

   It runs both gates afresh and writes `REPORT.md`; its last line is `REPORT clean` or
   `REPORT not clean`. The answers are under `## Answers in the model`, the map under
   `## What holds up each answer`, where a switch whose removal changes no answer reads
   `Holds up nothing: a finding for the person.`
6. **The findings go to the person.** A rule or assumption that holds up nothing is a finding, not
   a failure: the gate stays green. **A weak goal or a model gap found by the tools goes back to
   the person.** Dead code: a writer removes the rule and both gates run again. A weak goal: a new
   question, or a changed goal through a thaw. A model gap: the model grows and a bound goes, or
   `world.md` gains a promise through a thaw. No agent settles it by changing a question until the
   answer looks right.

Tell the person each answer in the report's words, with the bounds beside it, and whether
`Model.lean` builds its machine from `Impl.handlerWithout` or is a second copy of the code. An
answer about the model is not a proven goal. Then suggest `/connect <component>`.
