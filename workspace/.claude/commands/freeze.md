---
description: Show the person each goal beside its reading and the breaker's findings, ask for approval of the statements, and freeze the goal files by hash
argument-hint: <component>
---

# Freeze — approve the statements and freeze them

The one point where a person signs. They approve what must be true, in plain words, once; from
then on no agent can change it.

**Steps of `FACTORY.md`: 5.**

## Arguments

`$ARGUMENTS` is the component. With none, ask. If `frozen.sha256` is in its folder, it is frozen
already: a change needs a thaw first (Step 4 says what it costs).

## Who decides what

- **The person decides** whether the statements say what they mean: the goals, the assumptions,
  the bounds, and what `factory.json` says must be proven. They approve the statements, never the
  proofs, and never need to read Lean.
- **Lean and the gate decide** nothing about what the goals should say. The freeze tool refuses a
  freeze the read-back has not cleared or the rows do not clear: it has Lean decide every row again
  itself. After it, the gate's `frozen` and `approval` checks compare the files with their hashes,
  and its `rows` check decides every frozen row again, on every run.
- You show, ask, and run the freeze once the person has said yes.

## Steps

1. **Check that nothing blocks.** Run all three and relay their lines:

   ```
   make check-spec COMPONENT=<component>
   node .claude/factory/bin/read-back.ts status <component> --readings
   node .claude/factory/bin/rows.ts check <component>
   ```

   Unless they end in `CHECK-SPEC pass`, `READ-BACK clear: nothing blocks approval` and
   `ROWS clear: …`, stop: each `BLOCKED` line says who acts next, and `/spec <component>` is where
   it is settled.
2. **Show what is being approved**, in plain words, Lean only if the person asks: each goal as
   `status --readings` printed it (the sentence, the recorded reading, the comparison and who made
   it); each assumption and bound, as

   ```
   node .claude/factory/bin/trust-list.ts <component>
   ```

   prints them (the proofs take the assumptions as given until a contract test checks them); each
   recorded finding of the breaker with its mark; the rows as `rows.ts check` printed them, with
   each answer beside Lean's verdict, each row where the Lean was kept after a mismatch, and each
   goal approved without rows, which only its reading speaks for; and from `factory.json` the files
   to be frozen.
   The record holds findings only: what a breaker tried, or whether one ran, is known only from the
   `/spec` conversation. Do not soften a difference: a `narrower` reading is shown as narrower.
3. **Ask** with AskUserQuestion: approve these statements and freeze them, or not yet. For "not
   yet", suggest `/goals` for a sentence or `/spec` for the Lean. For yes, ask for the name to
   record. A draft is the person's choice too, and its name says so, such as
   `draft, no person approved it`; never record a person's name for a draft. Then:

   ```
   make freeze COMPONENT=<component> APPROVED_BY="<name>"
   ```

   The guard asks the person to confirm it. The tool has Lean decide every row again (the one step
   of the freeze that runs Lean), prints one line per check and ends in `FROZEN <component>:` or
   `NOT FROZEN <component>`. Relay every `REFUSED <check> …; next: …` and `BLOCKED …` line and do
   what its `next:` says. It refuses an answer or a choice marked as an agent's draft unless the
   person asks, knowingly, for a draft to be frozen:

   ```
   make freeze COMPONENT=<component> APPROVED_BY="<name>" DRAFT=1
   ```
4. **Say what the freeze means.** The goal files are hashed into `frozen.sha256`; the guard refuses
   an edit to them, and the gate's `frozen` check catches what gets past it. A changed goal goes
   back to the person and is frozen again. It costs a thaw, which the person confirms,

   ```
   node .claude/factory/bin/freeze.ts <component> --thaw --approved-by "<name>"
   ```

   then the change through `/goals` or `/spec` with a new reader, the breaker and the rows (the
   answers already given stay in `rows.json`; Lean decides them against the new goals), this
   command again, and every proof, wrong version and certificate through the gates again.

Then suggest `/prove <component>`. Approval is the person's answer in this run, never taken from
silence, an earlier conversation or an agent. Never thaw to make a proof easier.
