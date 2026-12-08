---
description: Translate the goals into Lean, have a fresh reader turn them back into English and a breaker try to break them, settle every difference with the person, then ask the person rows of behaviour blind and have Lean decide them, step by step from what read-back.ts status and rows.ts say
argument-hint: <component>
---

# Spec — translate the goals, read them back, try to break them, check behaviour

A writer turns each sentence into a Lean goal. A reader that never saw the sentences says what
the Lean says, and a breaker tries to show a goal wrong. The person settles every difference.
Then the person answers rows of concrete behaviour blind, "should this happen?", Lean decides each
row from the goals, and a tool compares: a goal is cleared only through rows, or by the person's
choice to approve a goal that does not fit them without rows.

**Steps of `FACTORY.md`: 3, 4.**

## Arguments

`$ARGUMENTS` is the component. With none, ask.

- `goals.md` missing or empty, or `world.md` missing: suggest `/goals <component>` and stop.
- `frozen.sha256` in the folder: the goals are frozen, and the tools refuse a reading of a frozen
  goal. A change needs a thaw first (the skill `factory-flow`, "Changing a frozen goal").

## Who decides what

- **The person decides**, wherever a reading differs from their sentence, which of the two
  stands, and what happens to each finding of the breaker.
- **Lean and the gate decide** whether `Spec.lean` keeps the grammar (`make check-spec`), whether
  it compiles (`make build`), and whether a finding is real: it counts only with a Lean file that
  compiles. `read-back.ts status` says what still blocks approval.
- **Lean decides** each row of behaviour, from the goals, and `rows.ts check`, a tool, compares
  its verdict with the person's answer. Neither you nor any agent compares a row.
- **You** carry lines between the agents, the tools and the person, and compare each reading with
  its sentence. That comparison is a judgement, and it may only block: `same` clears nothing, a
  goal clears only through rows. When in doubt, it is not `same`.

## The loop: status says what comes next

After every step below, run

```
node .claude/factory/bin/read-back.ts status <component> --readings
```

and do what its first `BLOCKED` line says. Each line is `ok …` or
`BLOCKED <id> <detail>; next: the writer|main session|person <what>`, with each sentence beside
its recorded reading, and the last line is `READ-BACK clear: nothing blocks approval` or
`READ-BACK blocked (<n>)`. On a component that has no `Spec.lean` yet, the first line sends the
writer.

- `next: the writer …`: step A.
- `next: the main session runs the read-back …`: step B.
- `next: the main session compares …`: step C for that goal.
- `next: the person …`: step D.
- Any other `next: the main session …`: do what it says.

**A reading that differs goes back to the Lean goals.** Whatever the person picks, `Spec.lean` or
a sentence changes, every reading is out of date, and status sends you through A and B again.

### A. The writer

Start a `factory-writer` with this and the `BLOCKED` line, word for word; for `change-lean` add
the reading, for a finding the person wants closed add the finding:

```
Component: <component>
Task: spec
```

Then run the three checks yourself, one at a time:

```
make lakefile COMPONENT=<component>
make check-spec COMPONENT=<component>
make build COMPONENT=<component>
```

A `FAIL` line goes back to the writer, word for word, until `CHECK-SPEC pass` and `BUILD ok`.
After a thaw, a first error outside `Spec.lean` shows that `Spec.lean` compiled; `/prove` rewrites
those files.

### B. The read-back, then the breaker

1. `make read-back COMPONENT=<component>`. Its last line starts with `BUNDLE <component>:` and
   ends with the reader's whole prompt. A `REFUSED bundle …` line goes where its `next:` says, and
   after `NO BUNDLE <component>: the reader is given nothing` no reader is started.
2. Start a new `factory-reader` whose whole prompt is that one line, nothing else:

   ```
   Bundle: <transient>/readback/<component>/Spec.lean
   ```

   Never a second message to a reader. One that answers `contaminated` is spent: start another.
3. Write the reader's whole answer, word for word, to
   `<transient>/readings/<component>/answer.txt`, and split it into one reading per goal:

   ```
   node .claude/factory/bin/read-back.ts save <component> --answer <transient>/readings/<component>/answer.txt
   ```

   It prints the `record` line for each goal. A `REFUSED save …` line says who acts next.
4. Step C for each goal.
5. Start a `factory-breaker` with this, and each `Empty: suspected …` line of the readings and
   each finding to try again as a lead, word for word:

   ```
   Component: <component>
   ```

   Record a finding only when its `build` line reports a successful build, its `specSha256` is
   what `shasum -a 256 components/<component>/Spec.lean` prints now, and its theorem says what the
   finding says. Give `--goal` when the finding names one:

   ```
   node .claude/factory/bin/read-back.ts breaker <component> --finding <file> --goal <N>
   ```

   A suspicion with no file is shown to the person as a suspicion. Nothing records that a
   breaker ran: quote to the person what it tried.

### C. Compare and record

Lay the reading beside the goal's sentence in `goals.md`:

| Comparison | When |
| :-- | :-- |
| `same` | the reading says what the sentence says, under the same conditions, no more and no less |
| `narrower` | the reading promises less: fewer cases, one more condition, a weaker conclusion, a history `world.md` allows and the reading rules out |
| `different` | the reading is about another property, or promises more than the sentence |
| `empty` | the statement is true of any code, or of no code, as a breaker finding shows |

Run the line `save` printed for the goal, with the comparison in place of `<comparison>`:

```
node .claude/factory/bin/read-back.ts record <component> --goal <N> --reading <transient>/readings/<component>/goal-<N>.txt --comparison <comparison>
```

`record` refuses `same` for a reading that says `not readable` or `Empty: suspected`, or lists
under `Gaps:` a name the goal uses, and its `next:` says what to record instead. A comparison the
person makes is recorded with `--by <name>`; otherwise the record says `compared by agent`.

### D. The person

Show what the `BLOCKED` line is about, in plain words and in full: the sentence, the reading and
your comparison side by side, or the finding's input and what goes wrong. Ask with
AskUserQuestion. For a goal whose reading is not `same`:

| Choice | What it means |
| :-- | :-- |
| `keep-lean` | The Lean stays. The person rewrites the sentence in `goals.md` so that it says what the Lean says. |
| `change-lean` | The sentence is right. The Lean goal goes back to the writer, who writes it again to say it. |
| `change-sentence` | The person rewrites the goal: they meant something else. The writer then translates the new sentence again. |

```
node .claude/factory/bin/read-back.ts resolve <component> --goal <N> --choice <choice> --by <name>
```

For an open finding of the breaker:

| Mark | What it means |
| :-- | :-- |
| `handled` | Something was changed because of it: the Lean, a sentence or `world.md`. The person takes it as closed. |
| `accepted` | Nothing changes. The person keeps the goals as they are, knowing the finding. |

```
node .claude/factory/bin/read-back.ts resolve <component> --finding <K> --choice <mark> --by <name>
```

- When status asks the person to rewrite a goal, write their new sentence into `goals.md` word for
  word, as they gave it; a changed promise goes into `world.md` the same way.
- The guard asks the person to confirm every `resolve`. Mark a finding `handled` only once the
  change is made and a breaker given it as a lead no longer reproduces it.
- Say what keeping an `empty` goal means: true of any code proves nothing, true of no code can
  never be proven.

### E. The rows, once the read-back is clear

1. **Generate.**

   ```
   node .claude/factory/bin/rows.ts generate <component>
   ```

   Its last line starts with `ROWS generated for <component>:`. A `REFUSED generate …` line goes
   where its `next:` says; without `Check.lean`, start a writer with `Task: spec` and that line.
   A line `note goal <N> has no check in Check.lean …` is a goal that does not fit the row form:
   ask the writer why (its `backToThePerson`), then the person whether to approve it without rows.
2. **Ask, blind.** Run `node .claude/factory/bin/rows.ts ask <component>`. For each line
   `ask row <k>: <world>; <calls> -> <answers>. Should this happen? (allowed or forbidden)`, ask the
   person with AskUserQuestion: the line's words and the two options, `allowed` and `forbidden`,
   **and nothing else**. No verdict, no reason, no goal, no guess of yours, no word from `Spec.lean`
   or `Check.lean`; one row per question, in the order printed. Then record their answer:

   ```
   node .claude/factory/bin/rows.ts answer <component> --row <k> --says <allowed|forbidden> --by <name>
   ```

   The guard asks the person to confirm each answer. A row of their own goes in with
   `node .claude/factory/bin/rows.ts add <component> --row "<flags>; <calls> -> <answers>" --by <name>`
   and is then asked like the others.
3. **Check.** Once every row is answered:

   ```
   node .claude/factory/bin/rows.ts check <component>
   ```

   Lean decides each row in a scratch tree and the tool compares. A
   `BLOCKED row <k> …; next: the person picks keep-lean, change-lean or change-sentence …` line now
   shows Lean's verdict and how Lean came to it: show it to the person beside their answer, ask, and
   record the choice the line names (`rows.ts resolve <component> --row <k> --choice <choice> --by <name>`).
   `keep-lean`: the row counts as Lean says, and the record and the report say the Lean was kept.
   `change-lean`: the writer changes the goal, then A, B and the rows again. `change-sentence`: the
   person rewrites the goal. A goal that does not fit the row form, on the person's word:
   `node .claude/factory/bin/rows.ts resolve <component> --goal <N> --choice without-rows --by <name>`.
   Every other `BLOCKED` line says who acts next. The last line is `ROWS clear: …` or
   `ROWS blocked (<n>)`.

## Done

When `make check-spec` ends in `CHECK-SPEC pass`, status ends in
`READ-BACK clear: nothing blocks approval`, and `rows.ts check` ends in `ROWS clear: …`; status
does not compare the comments with the sentences, and a reading clears no goal, so all three are
needed. Then suggest `/freeze <component>`.

Never record `same` to get past a block, never answer a row or pick for the person, and never
show a verdict before every row is answered: with nobody to ask, stop and list the `BLOCKED`
lines. The name given to `--by` is the person's own; for a draft no person approves, one that says
so, with `--draft` on every answer and choice: `--by "rehearsal draft, no person approved it"`. You
never edit `Spec.lean`; you write `goals.md` or `world.md` only on the person's word.
