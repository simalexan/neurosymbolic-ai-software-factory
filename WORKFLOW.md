# The user flow: from goals in plain words to a green gate and a report

Eight commands take one component through the fifteen steps of [FACTORY.md](FACTORY.md).
This document says, for each command, what it asks you, what it writes, and who decides.
The commands themselves are the files in `workspace/.claude/commands/`, the four agents
they start are in `workspace/.claude/agents/`, and the know-how they load on demand is in
three skills under `workspace/.claude/skills/`: `factory-flow` for the main session (what
each tool line means, the agents' prompts, the person's steps), `factory-writing` and
`factory-lean` for the writer (`factory-lean` for the breaker too).

The commands are thin on purpose. Each step runs a tool, relays its lines word for word,
and takes the next step from the tool's own line: every line of `read-back.ts` and
`freeze.ts` that blocks or refuses ends with `; next: the writer …`, `; next: the main session …`
or `; next: the person …`, and the gate prints `FAIL <check> <detail>` with file, line and
column. Nothing in the markdown is a check: an agent that ignored every word would get a
red verdict, never a false green.

Start Claude Code in `workspace/`. Every path below is relative to `workspace/`, and
`<transient>` is `/tmp/lean-factory` unless `FACTORY_TRANSIENT_DIR` names another absolute
path.

**No command was run as a slash command and no agent as an agent.** What follows is what
the command files say and what the tools behind them printed when run by hand, on the
sample `bell` and on copies of it in temporary folders. A fast test area,
`.claude/factory/tests/docs/`, holds the command and agent files to the tools as built.
Whether a model follows them is not shown.

## Overview

You decide what must be true, once, in plain words. Agents write everything else. Lean and
the gate decide when the work is done.

```
  a component worth a proof
     │
     ▼
  /goals <component>       asks you what must be true, and what the outside world promises
     │                     writes goals.md and world.md, in your words
     ▼
  /spec <component>        writer ─► Spec.lean, factory.json, Check.lean;  make lakefile, check-spec, build
     │                     reader, fresh, sees the Lean without its comments ─► one reading per goal
     │                     breaker ─► findings, each with a Lean file that compiles
     │                     asks you to pick wherever a reading differs ─► readback.json
     │                     rows.ts: rows of behaviour, asked blind; you answer; Lean decides ─► rows.json
     │                       ▲ a reading or a row that differs goes back to the Lean goals
     ▼
  /freeze <component>      shows each goal beside its reading and the rows, asks you to approve
     │                     make freeze ─► frozen.sha256, approval.json (with the rows)
     ▼
  /prove <component>       writer ─► Bridge.lean ─► Impl.lean; probe.ts ─► Proofs.lean, Verdict.lean
     │                            ─► Wrong.lean, wrong.json
     │                     gate agent: make factory-proof-gate ─► VERDICT green or red
     │                       ▲ a failed proof goes back to the writer
     ▼
  /understand <component>  asks you for the questions, the bounds and the switches
     │                     writer ─► Model.lean, model.json, tools/model.ts
     │                     make evidence ─► Certs/*.lean, evidence.json
     │                     gate agent: make factory-evidence-gate ─► VERDICT green or red
     │                     make report ─► REPORT.md, with the map of what holds up each answer
     │                       ▲ a weak goal or a model gap goes back to you
     ▼
  /connect <component>     asks you how the Lean core is tied to production
     │                     writer ─► connect/table.json ─► Table.lean
     │                            ─► connect/contracts/<name>.test.ts, one per assumption
     │                     or the observed step: writer ─► the adapter (α, γ)
     │                       you: observe.ts ─► connect/observed.json; you approve α (freeze)
     │                       writer ─► Observed.lean, ObservedProofs.lean
     │                       gate agent: make factory-connect-gate ─► VERDICT green or red
     ▼
  /report <component>      make report PARANOID=1 ─► REPORT.md
                           make factory-final-gate: CI on every change, or you in a
                             terminal; never an agent
                           gate agent, when you ask: make factory-component-gates

  /gate <component>        at any red verdict: the first failing check, and who acts next
```

## A component's files

Everything about a component is in `components/<component>/`, and that folder holds
nothing else: the gate's `layout` check refuses a file it does not know.

| File | Written by | Frozen | In git |
| :-- | :-- | :-- | :-- |
| `goals.md`, `world.md` | you; `/goals` writes them down | yes | yes |
| `Spec.lean`, `factory.json` | a writer agent, before the freeze; you approve the statements | yes | yes |
| `readback.json` | `read-back.ts` only | a record | yes |
| `rows.json` | `rows.ts` and `freeze.ts` only: the rows of behaviour, your answers, your choices, and, once every row is answered, Lean's hints | a record | yes |
| `Check.lean` | a writer agent, before the freeze: each goal decided one history at a time | no | yes |
| `frozen.sha256`, `approval.json` | `freeze.ts` only | a record | yes |
| `Bridge.lean`, `Impl.lean`, `Proofs.lean`, `Verdict.lean`, `Wrong.lean`, `wrong.json` | a writer agent | no | yes |
| `Model.lean`, `model.json`, `tools/model.ts` | a writer agent; optional | no | yes |
| `connect/table.json`, `connect/contracts/<name>.test.ts` | a writer agent; optional | no | yes |
| `Table.lean` | `connect.ts`, from `connect/table.json` | no, generated | yes |
| `connect/observed.json` | `observe.ts` only, the production harness; optional | no, generated; the guard refuses every other write | yes |
| `Observed.lean` | `connect.ts observed` only, from `connect/observed.json` | no, generated; the guard refuses every other write | yes |
| `ObservedProofs.lean` | a writer agent; with an observed step | no | yes |
| `connect/alpha.sha256` | a writer or the main session drafts it; you approve it | yes, when there is an observed step | yes |
| `connect/production/<name>.ts` | the sample's stand-in for production and its adapter; a real component keeps its adapter with its production code | no | yes |
| `Certs/<question>_<switch or all>.lean`, `evidence.json` | `evidence.ts` | no, generated | yes |
| `lakefile.toml` | `lakefile.ts`; the gate requires the generated text, byte for byte | no, generated | yes |
| `REPORT.md` | `report.ts` | no, generated | yes |

- **Frozen** means listed under `frozen` in `factory.json` and hashed into `frozen.sha256`.
  The four files above are always in that list; a component may add written files to it.
  The guard refuses an edit to a frozen file, and the gate's `frozen` check compares the
  hashes on every run.
- **A record** is written by one tool and by nobody else. The guard refuses every other
  write to it.
- **Not in git**, through `workspace/.gitignore`: `.lake/` and `lake-manifest.json`, which
  only a build in place leaves behind and nobody should run one, and the lock and drafts of
  the record tools.
- **Outside the repository**, under `<transient>/`: the gate's build trees (and the scratch
  trees of `rows.ts` and `probe.ts`, removed when each ends), the verdict
  files of the gate goals in `verdicts/`, the reader's bundle in `readback/`, the reader's
  answer and the readings `read-back.ts save` splits from it in `readings/`, and the
  breaker's scratch folders in `breaker/`. Nothing there is trusted.

The file formats are in
[workspace/.claude/factory/README.md](workspace/.claude/factory/README.md).

## 1. `/goals <component>`

Steps 0, 1 and 2. A conversation with you that ends in two short files. It writes no Lean.

**What it asks.** What the component does, what it talks to, and what a mistake in it
costs. Which two to five promises deserve a proof. The wording of each sentence, and what
each dependency promises: what it sends, how often, in what order, what can fail, what is
atomic. It asks in rounds of up to four questions. Two questions come before the list is
final: would a component that does nothing keep every promise, and would you say of each
sentence read back to you "that is all I meant, and nothing less".

**What it writes.** When the folder is missing it runs `make new COMPONENT=<component>`,
which creates `goals.md` and `world.md`, both empty, and nothing else. Then it writes
`goals.md`, one line `N. <sentence>` per goal, and `world.md`, one line `- <sentence>` per
promise. Lines that are already there are a draft, and it puts each one to you as a
question.

**You decide** which promises get a proof and every word of both files. Each line of
`world.md` becomes an `Assumption:` line in Lean and an entry of the trust list.

## 2. `/spec <component>`

Steps 3 and 4. It ends only when nothing blocks approval and the rows clear every goal.

**How it runs.** After every step the main session runs

```sh
node .claude/factory/bin/read-back.ts status <component> --readings
```

and does what its first `BLOCKED` line says: `next: the writer …` starts a writer,
`next: the main session runs the read-back …` starts the read-back below,
`next: the main session compares …` records a reading again, and `next: the person …` is a
question to you. On a new component, with no `Spec.lean` yet, the first line sends the
writer.

**What happens.** A `factory-writer` writes `Spec.lean` and `factory.json`. The main
session then runs three checks:

```sh
make lakefile COMPONENT=<component>
make check-spec COMPONENT=<component>
make build COMPONENT=<component>
```

`make check-spec` reads text and ends in `CHECK-SPEC pass` or `CHECK-SPEC fail (N problems)`.
`make build` compiles in a scratch tree and prints `BUILD ok`, `BUILD failed` or
`BUILD not started: …`, then a last line saying that it is not a verdict. A Lean warning
fails it, as it fails the gate: both build with warnings as errors.

```sh
make read-back COMPONENT=<component>
```

writes the reader's bundle, `Spec.lean` with every comment removed, to
`<transient>/readback/<component>/Spec.lean`. A new `factory-reader` gets one line, the
path of that file, and writes what each goal says. It never sees your wording: the guard
is built to refuse it every read outside that folder, and its definition starts it without
any `CLAUDE.md`. The main session writes the reader's whole answer to
`<transient>/readings/<component>/answer.txt` and splits it:

```sh
node .claude/factory/bin/read-back.ts save <component> --answer <transient>/readings/<component>/answer.txt
```

`save` writes one reading per goal and prints, for each goal, the `record` line to run. It
records nothing, and it refuses an answer whose blocks are not the goals of `factory.json`.
The main session compares each reading with your sentence as `same`, `narrower`,
`different` or `empty` and runs that line with the comparison. `record` refuses `same` for
a reading that says `not readable` or `Empty: suspected`, or lists under `Gaps:` a name the
goal uses.

A `factory-breaker` then tries to show a goal wrong as a statement: false for any code, or
true of any code. A finding counts only with a Lean file that compiles, and is recorded
with `read-back.ts breaker`. `status` prints one line per goal and per finding, `ok …` or
`BLOCKED … ; next: …`, each sentence beside its reading, and
`READ-BACK clear: nothing blocks approval` or `READ-BACK blocked (<n>)`.

**The rows.** A reading is a judgement of the main session, and may only block: `same` clears
nothing. A goal clears through rows of behaviour, which you answer and Lean decides. Once the
read-back is clear, the main session runs

```sh
node .claude/factory/bin/rows.ts generate <component>
```

which compiles `Spec` and `Check` in a scratch tree, has compiled Lean list every history up to 4
calls (`--bound`, at most 8), and adds the rows to ask to `rows.json`, unanswered: per goal a
behaviour it forbids and an allowed near miss of it, every behaviour of one call, and a few longer
histories. It writes no verdict and no reason anywhere, and numbers the rows in an order that does
not follow why they were picked. Then

```sh
node .claude/factory/bin/rows.ts ask <component>
```

prints one question per row, such as
`ask row 3: not pressed; noise -> ring. Should this happen? (allowed or forbidden)`, and the main
session asks you each one, its words only. Your answer is recorded under your name, which the guard
asks you to confirm:

```sh
node .claude/factory/bin/rows.ts answer <component> --row <k> --says <allowed|forbidden> --by <name>
```

Once every row is answered, `node .claude/factory/bin/rows.ts check <component>` has Lean decide
each row in a scratch tree (forbidden by goal N, a theorem; or allowed up to the bound, with an
implementation Lean checked) and the tool compares. A row on which you and Lean disagree blocks,
with Lean's verdict and how Lean came to it, until you pick `keep-lean` (the row counts as Lean
says; the sentence need not change, and the record says the Lean was kept), `change-lean` or
`change-sentence`. A goal is clear when a row it forbids and an allowed row one call or one answer
away both agree with you, every behaviour of one call that Lean decides is answered in agreement,
and no disagreement is left without your choice. The last line is `ROWS clear: …` or
`ROWS blocked (<n>)`. A goal that does not fit the row form (it looks at more than the answers,
compares two histories, speaks of what must happen eventually, or ranges over unbounded data)
has no check in `Check.lean`, and you approve it without rows:
`node .claude/factory/bin/rows.ts resolve <component> --goal <N> --choice without-rows --by <name>`.
The record, the gate and the report say so.

**What it asks.** For each goal whose reading is not `same`, which of the two stands:

| Choice | What it means |
| :-- | :-- |
| `keep-lean` | The Lean stays. You rewrite the sentence in `goals.md` so that it says what the Lean says. |
| `change-lean` | The sentence is right. The Lean goal goes back to the writer. |
| `change-sentence` | You meant something else. You rewrite the goal, and the writer translates it again. |

For each finding of the breaker, whether it is `handled` (something was changed because of
it) or `accepted` (nothing changes, and you keep the goals knowing it). The choices are
recorded under your name with `read-back.ts resolve`, and the guard is built to ask you to
confirm each one.

Then each row, blind: allowed or forbidden. Then, for each row on which you and Lean disagree,
which of the two stands; and for a goal with no check, whether you approve it without rows.

**What it writes.** `Spec.lean`, `factory.json`, `Check.lean`, `lakefile.toml`, `readback.json`
and `rows.json` in the component folder; the bundle, the readings and the breaker's folder under
`<transient>/`.

**You decide** every difference between a reading and a sentence, what happens to
every finding, every row, and every disagreement between your answer and Lean's verdict. The
comparison of a reading is a judgement of the main session, so you see each pair again at
`/freeze`; the comparison of a row is a tool's. Whatever you pick, `Spec.lean` changes, the readings are out of
date, and `status` sends the work through the writer, the three checks and a new reader
again. It is finished
when `make check-spec` ends in `CHECK-SPEC pass`, `status` ends in
`READ-BACK clear: nothing blocks approval`, and `rows.ts check` ends in `ROWS clear: …`.

## 3. `/freeze <component>`

Step 5, the one point where you sign.

**What it asks.** It shows each goal with your sentence, its reading and the comparison;
the rows with your answers beside Lean's verdicts; each assumption and each bound, as
`trust-list.ts` prints them; each finding of the breaker with its mark; and which files get
frozen. Then it asks: approve these statements
and freeze them, or not yet. For approval it asks for the name to record. You approve the
statements, never the proofs: the proofs do not exist yet.

**What it writes.** After your yes it runs

```sh
make freeze COMPONENT=<component> APPROVED_BY="<name>"
```

The guard is built to ask you to confirm that command, and to refuse it to every agent.
The freeze tool runs its checks again and prints one line each. It has Lean decide every row
again itself, in a scratch tree: the one step of the freeze that runs Lean. A refusal starts with
`REFUSED <check>` or `BLOCKED` and ends with who acts next; the last line then starts with
`NOT FROZEN`. On success the last line starts with `FROZEN <component>:`, and
`frozen.sha256` and `approval.json`, which holds the rows, are written, and `rows.json` with them.

**A draft is your choice too.** To let the build go on before you approve, the name on
record must say so, such as `draft, no person approved it`. The gate prints that name with
its `approval` check on every run. Answers and choices an agent gave as a draft (`--draft`) are
refused unless you ask for a draft to be frozen, knowingly:
`make freeze COMPONENT=<component> APPROVED_BY="<name>" DRAFT=1`. The sample `bell` is frozen
that way.

**You decide** whether the statements say what you mean. No tool can check that a person
was asked: the tool records the name it is given.

## 4. `/prove <component>`

Steps 6 to 9. Writer agents write and rewrite freely; only the gate says done.

**What happens.** One `factory-writer` at a time, in this order: the bridge (only when the
component has sub-goals), the implementation with one proof per goal, the wrong versions.
Before it proves anything, the writer runs the probe on its implementation:

```sh
node .claude/factory/bin/probe.ts <component>
```

Compiled Lean tests each goal that has a check, over every history up to six calls, on the
implementation, on it with each rule removed, and on each wrong version. Each counterexample comes
with a proof Lean checked; "no counterexample" is the tool's claim, never evidence. A
counterexample for the implementation goes back to the writer; a wrong version's becomes its
theorem; a rule nothing breaks is a finding for you.
Then a `factory-gate` agent runs

```sh
make factory-proof-gate COMPONENT=<component>
```

and relays the lines. On `VERDICT red` the first failing check goes back to the writer
that owns the file, word for word, and the gate runs again. After three rounds on the same
failing check the command stops and tells you.

**What it asks.** Nothing, unless something comes back to you:

- a goal that Lean proves false for any code. The writer leaves a theorem
  `Verdict.goalN_false`, the gate reports the goal as `false as written`, and it stays red;
- a goal the implementation breaks on a history Lean checked, while the writer has not fixed
  it: a theorem `Verdict.goalN_refuted`, the probe's proof, and the gate reports the goal as
  `refuted for this implementation`, red;
- a goal that is still unproven after the attempts. There is never a `sorry`;
- a goal that no wrong version breaks, which may say nothing;
- a bridge that will not prove: the sub-goals are too weak or a goal is false.

Each of these is about the frozen `Spec.lean`, so changing it costs a thaw.

**What it writes.** `Bridge.lean`, `Impl.lean`, `Proofs.lean`, `Verdict.lean`, `Wrong.lean`,
`wrong.json`, and `lakefile.toml` again whenever a Lean file is added.

**Lean and the gate decide** whether the work is done. A writer's report is not a pass,
and neither is `BUILD ok`. Green says that every goal holds in the model, checked by Lean,
for the Lean implementation, and that every wrong version is proven wrong.

## 5. `/understand <component>`

Steps 10 to 12.

**What it asks.** The questions, each asking whether a bad state can be reached, such as
"Can the bell ring twice?". The bounds, which are what the model leaves out to stay small
enough to search. The switches, which are every rule of the implementation and every
assumption that the model can remove on its own. Later it brings you each rule or
assumption that holds up nothing.

**What it writes.** A `factory-writer` writes `Model.lean`, `model.json` and
`tools/model.ts`. To look at one answer:

```sh
node .claude/factory/bin/ask.ts <component> --question <id>
```

It prints `Answer: no, in the model.` or `Answer: yes, in the model.`, the evidence and
the bounds, and says in its last line that this is the tool's claim. Then

```sh
make evidence COMPONENT=<component>
```

asks every question of the full machine and of each machine with one switch removed, and
writes one certificate per answer under `Certs/`, `evidence.json` and `lakefile.toml`. A
`factory-gate` agent runs

```sh
make factory-evidence-gate COMPONENT=<component>
```

and Lean checks every certificate with its own step function. Finally the main session
runs

```sh
make report COMPONENT=<component>
```

which runs both gates again and writes `REPORT.md`. Its section "What holds up each answer"
is the map: a switch whose removal changes an answer holds up that question; one whose
removal changes nothing reads `Holds up nothing: a finding for the person.`

**You decide** which questions matter, which bounds you accept, and what an idle rule
means: dead code, a weak goal, or a gap in the model of the outside world. It is a finding,
not a failure, and the gate stays green.

**Lean and the gate decide** every answer. The search tool only claims.

## 6. `/connect <component>`

Steps 13 and 14. Lean checks only the Lean version; this command ties it to the code that
runs, as far as you choose.

**What it asks.** Which of four ways ties the Lean core to production: one data file that
both read, tests that run both on many inputs and compare, generating one from the other, or
the observed step. Where the production code lives. Against which account and environment of each real
service a contract test may run, and whether an assumption nobody can test stays on trust.

**What it writes.** For the first way, a `factory-writer` writes `connect/table.json`, and

```sh
node .claude/factory/bin/connect.ts table <component>
```

generates `Table.lean` from it. The proof gate then compiles `Table.lean` with the proofs,
and its `table` check fails unless the file is byte for byte the generated text. For each
assumption the writer writes one file `connect/contracts/<name>.test.ts` whose first line
names its assumption, and

```sh
node .claude/factory/bin/connect.ts contracts <component>
```

lists each assumption with its test and ends in `CONTRACTS pass (…)` or
`CONTRACTS fail (…)`. For the sample it ends in
`CONTRACTS fail (3 problems; 3 assumptions, 0 contract tests)`.

**The observed step.** Production's own decision code is run by a harness over every
abstract state and call it can reach, through an abstraction α that you approve. A writer
writes the adapter: it imports production's initial record and step (never a copy), and says
how a record reads as the Spec's terms (α), which records and messages stand for each abstract
state and call (γ), and up to which depth every history is replayed. The harness runs
production's code, so you run it, or confirm it when the guard asks:

```sh
node .claude/factory/bin/observe.ts <component>
```

It writes `connect/observed.json`, or refuses with a finding: the abstraction hides state that
production's step reads, or the step is not deterministic. Its first line names the commit it
recorded, or ends `with no commit recorded (no repository around the adapter, or no commit yet)`.
A writer then runs `node .claude/factory/bin/connect.ts observed <component>`, which generates
`Observed.lean`, and proves each goal of `Observed.handler` in `ObservedProofs.lean`. You
approve α by its hash: `connect/alpha.sha256` holds the adapter's SHA-256 and path, and
`factory.json` freezes it, so the approval is a freeze and a changed adapter is a thaw. A gate
agent runs

```sh
make factory-connect-gate COMPONENT=<component>
```

which compiles `Spec`, `Bridge`, `Observed` and `ObservedProofs` and nothing of `Impl`. A goal
production's step breaks turns it red, with the goal `broken`: a finding about production, for
you. The gate never runs production; the re-run does, and you run or confirm it:

```sh
make observed-rerun COMPONENT=<component>
```

It ends `OBSERVED-RERUN pass` when the harness, run again, writes the file byte for byte.
With a recorded commit it also requires the adapter's folder unchanged since that commit; with
none, it compares the working tree as it is. The sample `bell` has no commit to record, since
this repository has none, and its stand-in for production is in
`components/bell/connect/production/`.

**What stays open.** No tool checks that `Impl.lean` reads the table or that production
reads the same file. A listed contract test shows that a file exists, not that it passes.
Contract tests run against the real service when you say so, and the gate never runs one. The
observed step holds for production's step as observed, checked by Lean: records that α maps to
a state and the harness never ran, the code around the step, the harness, α's meaning and the
deployed commit are not checked. Not built: more than 1,000 abstract states, and calls that
carry data.

## 7. `/report <component>`

Step 15.

**What it writes.** The main session runs

```sh
make report COMPONENT=<component> PARANOID=1
```

The goal runs the proof gate, the evidence gate when the component has a `model.json`, and the
connect gate and the observed re-run when it has a `connect/observed.json`, into a folder of its
own, and writes `REPORT.md` from exactly those verdicts, the re-run's lines and the component's
files. The re-run runs production's code. With an observed step the report has a section
"Production's step, as observed": each goal as "holds for production's step as observed at
commit X, checked by Lean" (or with no commit recorded, said so), beside the re-run's line, with
what was tested and not proven and what was not checked. It never reads a verdict file it finds. Its lines are
`wrote <component>/REPORT.md`, one `not clean: <reason>` per reason, and `REPORT clean` or
`REPORT not clean`. A red verdict does not stop the report: a report on a red component
says which goals are unproven. Then

```sh
node .claude/factory/bin/check-claims.ts components/<component>/REPORT.md
```

checks the words of the report.

**What it asks.** Nothing. It tells you what the report lists as open: an unproven goal,
an untested assumption, a bound of the model, production code that is not tied.

**You decide** whether that is acceptable and whether the change ships.

**On every change**, CI runs the final gate, `make factory-final-gate`: the type check, the
tooling tests, and the gates at the paranoid level for every frozen component, with the
observed re-run where there is an observed step. Its closing line starts with
`FINAL GATE green:` or `FINAL GATE red:` and names each part that failed and each component
that is not frozen. `.github/workflows/gates.yml` at the repository root splits it into jobs
that run at the same time: the fast checks, one job per area of Lean-running tests, and
`make factory-component-gates`. That layout has not run yet; the old layout of one job ran
once ([CONTAINER.md](CONTAINER.md#ci)).

No agent runs the final gate. On one Mac it took 8 minutes 16 seconds, 9 minutes 44 seconds
and 10 minutes 13 seconds ([TRUST.md](TRUST.md#never-run)), and an agent's Bash command stops
at ten minutes. You run it in a terminal of your own. When you ask for the gates of every
frozen component in the session, a gate agent runs `make factory-component-gates`: the final
gate without the tests. Its closing line starts with `COMPONENT GATES green:` or
`COMPONENT GATES red:`. It runs the observed re-run too, and with it production's code.

## 8. `/gate <component>`

Explains a red verdict. It changes no file.

It reads the first line that starts with `FAIL`, quotes it, says what that check means,
and names who acts next. The writer acts on a proof that does not compile, an obligation
that fails, a banned construct in its own file. You act whenever the check names something
no agent may touch: a frozen file, a sentence, a record, the kit, the toolchain, or a goal
that is false as written. Its two tables list every check of the gate and every line of
the auditor.

## Who decides what

| | Decides | Never does |
| :-- | :-- | :-- |
| You | which promises get a proof; every sentence of `goals.md` and `world.md`; which stands where a reading differs; your answer to every row of behaviour, and which stands where it differs from Lean's; which goals are approved without rows; what happens to a breaker finding; the approval; the questions and bounds of the model; what an idle rule means; how production is tied, and the abstraction of an observed step; whether what the report leaves open is acceptable | needs to read Lean |
| Lean and the gate | whether a proof is a proof; whether the files are the approved ones; every row's verdict; every goal's status; every answer; the verdict | makes a judgement call |
| The main session | nothing. It starts agents, carries lines between them word for word, asks you the rows blind, and compares readings, which may only block | edits a frozen file; records `same` to get past a block; answers a row or shows a verdict before every row is answered; restates a status |
| Writer agents | how the Lean, the proofs, the wrong versions and the tools are written | edits a frozen goal or declares a pass |
| The reader agent | nothing. It says what the Lean says | sees your wording |
| The breaker agent | nothing. It brings findings, each with a Lean file | records a finding itself |
| The gate agent | nothing. It runs one goal and relays what it printed | repairs or judges |

## The three loop-backs

1. **A failed proof goes back to the writer.** In `/prove` and after `/gate`: the gate's
   lines go to a writer agent, word for word, and the gate runs again. Nobody repairs a
   proof between two gate runs but the writer.
2. **A reading or a row that differs goes back to the Lean goals.** In `/spec`: you pick, the
   Lean or the sentence changes, and the read-back starts again with a new bundle and a new
   reader, and the rows are checked again. Approval is blocked until `status` and the rows are
   clear.
3. **A weak goal or a model gap found by the tools goes back to you.** In `/understand`: a
   rule or assumption that holds up nothing is yours to judge. No agent settles it by
   changing a question until the answer looks right. If the goal has to change, that is a
   thaw.

## Changing a frozen goal

A changed goal goes back to you and is frozen again. No agent edits a frozen file to fix a
typo: a typo in a goal is a changed goal. The steps, as rehearsed on a copy of `bell` in a
temporary folder:

1. **Thaw.** You confirm it, as for the freeze:

   ```sh
   node .claude/factory/bin/freeze.ts <component> --thaw --approved-by "<name>"
   ```

   It prints `THAWED <component> by <name>: removed frozen.sha256 and approval.json. The goals are open again.`
   `readback.json` and `rows.json` stay: your answers are kept, and Lean decides them against the
   changed goals at the next `rows.ts check`. From here until the next freeze every gate is red at `frozen`
   and `approval`, and `make report` writes a report that says so and ends in
   `REPORT not clean`.
2. **Change it, with the person.** `/goals <component>` for a sentence, `/spec <component>`
   for the Lean. In the rehearsal a changed sentence in `goals.md` made `check-spec.ts`
   fail at `sentences`. Once the comment in `Spec.lean` followed, `status` printed a line
   `BLOCKED goal <N> was read against an older Spec.lean` for each goal: a change to that
   file, even to one comment, outdates every reading.
3. **Read back again, break again, and freeze again.** A fresh reader reads the new
   bundle, and the breaker runs again on the new goals, as in `/spec`. While anything
   blocked, the freeze tool printed
   the `BLOCKED` lines and `NOT FROZEN bell (2 refusals)`. After a new bundle and new
   readings it printed `READ-BACK clear: nothing blocks approval`, and the freeze printed
   `FROZEN bell: 4 files hashed into frozen.sha256, approved by …`.
4. **Prove again.** Every proof, wrong version and certificate goes through the gates
   again, because they were about the old goals. In the rehearsal only a comment had
   changed, and the proof gate was green at once.

Never thaw to make a proof easier. A goal the writer cannot prove goes to you as unproven,
or as false as written with its Lean proof.
