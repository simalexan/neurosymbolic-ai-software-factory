# The factory tooling

This directory holds the machinery of the Lean-gated factory: the gate, the scan, the
search tools, the read-back, rows and freeze tools, the probe, the guard and the report. This document is
the reference for the file formats they agree on, for every tool with its usage line and
exit codes, and for what each check prints when it fails.

How the machinery works and why is in five documents at the repository root:
[GATE.md](../../GATE.md), [EVIDENCE.md](../../EVIDENCE.md),
[GUARD.md](../../GUARD.md), [SCAN-HOOK.md](../../SCAN-HOOK.md) and
[SETTINGS.md](../../SETTINGS.md). The process is [FACTORY.md](../../FACTORY.md).

**The code is the authority on behaviour.** Each module states what it claims, under which
assumptions and what it leaves out in its header comment, and its test under `tests/` holds
it to that. This document points to the module where a rule lives.

Three kinds of path appear below. A path that starts with `bin/`, `src/`, `tests/`,
`lean/`, `audit/` or `templates/` is relative to this directory,
`workspace/factory/`. A file of a component, such as `Spec.lean` or
`Certs/Q1_all.lean`, is relative to `components/<name>/`. Commands are run from
`workspace/`, the directory you start Claude Code in.

## What this directory holds

| Path | Holds |
| :-- | :-- |
| `bin/` | one `.ts` file per command-line tool or hook. Node 24 runs them directly |
| `src/<area>/` | the tooling, in small modules: `component`, `spec`, `frozen`, `scan`, `gate`, `evidence`, `readback`, `rows`, `guard`, `report`, `claims`, `connect`, `observe`, `scaffold`, `util` |
| `src/types.ts` | the shared types of the file formats below |
| `tests/<area>/` | fast tests |
| `tests/lean/<area>/` | tests that run Lean |
| `lean/` | the Lake package `factory`, library `Factory`: the certificate library and the rows' definitions and lemmas ([README](lean/README.md)) |
| `audit/` | the Lake package `auditor`: the stand-alone auditor ([README](audit/README.md)) |
| `templates/component/` | one complete placeholder component for a writer to read ([README](templates/component/README.md)) |
| `vendor/doppio/` | the checker Doppio as its authors published it, with its licences ([README](vendor/doppio/README.md)) |
| `kit.sha256` | the record of the kit's own Lean files |

The kit has no runtime dependency. The two development dependencies of the workspace,
`typescript` and `@types/node`, serve the type check only.

## A component's files

`components/<name>/` holds these files and nothing else. The table is `FIXED` in
`src/component/closed-world.ts`.

| File | Written by | Kind | Lean module |
| :-- | :-- | :-- | :-- |
| `goals.md` | the person | frozen | |
| `world.md` | the person; an agent drafts | frozen | |
| `factory.json` | a writer agent; the person approves | frozen | |
| `Spec.lean` | a writer agent; the person approves the statements | frozen | `Spec` |
| `frozen.sha256`, `approval.json` | `bin/freeze.ts` only | record | |
| `readback.json` | `bin/read-back.ts` only | record | |
| `rows.json` | `bin/rows.ts` and `bin/freeze.ts` only | record | |
| `Check.lean` | a writer agent, before the freeze | written | `Check` |
| `Bridge.lean`, `Impl.lean`, `Proofs.lean`, `Verdict.lean`, `Wrong.lean` | a writer agent | written | `Bridge`, `Impl`, `Proofs`, `Verdict`, `Wrong` |
| `wrong.json` | a writer agent | written | |
| `Model.lean`, `model.json`, `tools/model.ts` | a writer agent; optional | written | `Model` |
| `connect/table.json` | a writer agent; optional | written | |
| `connect/contracts/<name>.test.ts` | a writer agent; optional | written | |
| `Table.lean` | `bin/connect.ts`, from `connect/table.json` | generated | `Table` |
| `connect/observed.json` | `bin/observe.ts` only, the production harness; optional | generated | |
| `Observed.lean` | `bin/connect.ts observed`, from `connect/observed.json` | generated | `Observed` |
| `ObservedProofs.lean` | a writer agent; with an observed step | written | `ObservedProofs` |
| `connect/alpha.sha256` | drafted by a writer or the main session; the person approves it by freezing it | written | |
| `connect/production/<name>.ts` | the sample's stand-in for production and its adapter; a real component keeps both with its production code | written; no gate reads it | |
| `Certs/<question>_<switch or all>.lean` | `bin/evidence.ts` | generated | `Certs.<question>_<switch or all>` |
| `evidence.json` | `bin/evidence.ts` | generated | |
| `lakefile.toml` | `bin/lakefile.ts` | generated | |
| `REPORT.md` | `bin/report.ts` | generated | |

- The only folders are `Certs`, `connect`, `connect/contracts`, `connect/production` and `tools`.
- Not allowed: a symlink, `lakefile.lean`, a `lean-toolchain`, any other `.lean` file, any
  other file or folder, and two paths that differ only by letter case. The only
  `lean-toolchain` is the workspace's.
- Passed over unread: every dot-entry, such as `.lake/`, and `lake-manifest.json` in the
  component folder itself. A build in place leaves both behind; no gate, no freeze and no
  lakefile check reads or copies them.
- The frozen set is whatever `factory.json` lists in `frozen`. It must include `Spec.lean`,
  `factory.json`, `goals.md` and `world.md`, and may add written files.

Names:

- **A component name** is lowercase letters and digits, in groups joined by single dashes,
  at most 64 characters (`isComponentName` in `src/component/workspace.ts`).
- **A path** in a record is relative, with forward slashes and plain ASCII segments: no
  `..`, no leading dot or dash, no space (`src/component/safe-path.ts`).
- **A Lean name** in a JSON file is identifiers of ASCII letters, digits, underscore and
  prime, joined by dots, at most 255 characters (`src/component/lean-name.ts`). Lean allows
  more; the narrow form is the same text in JSON, in TOML, on a command line and as a file
  name.

## `goals.md` and `world.md`

`goals.md`: one line per goal, `N. <sentence>`, with N running 1, 2, 3.
`world.md`: one line per promise of the outside world, `- <sentence>`. It may be empty.

```
1. The bell rings exactly once if a press arrives, however many times the press arrives and whatever else arrives.
2. The bell never rings if the button was never pressed.
```

```
- the wire delivers calls in any order and any number of times.
- the wire delivers a press only if the button was really pressed.
```

Blank lines are allowed. Any other line is a fault: a heading or a second line under a
goal would be words of the person that never reach Lean. A sentence is not empty, has no
space at either end, and holds no tab, no control or invisible character and no Lean
comment delimiter. Line ends are LF. The rules are in `src/spec/sentences.ts`.

## `Spec.lean`: the comment grammar

Four kinds of line tie a Lean declaration to a sentence. Each is one physical line, with
exactly one space inside the delimiters, directly above its declaration:

```
/-- Goal N: <sentence> -/        above   def GoalN (h : Handler) : Prop :=
/-- Sub-goal N: <sentence> -/    above   def SubN (h : Handler) : Prop :=
/-- Assumption: <sentence> -/    above a structure field, an inductive constructor or a def
/-- Bound: <sentence> -/         above a field, a constructor, or a def, abbrev, structure or inductive
```

- A `Goal N:` or `Sub-goal N:` line starts its line, and so does the `def` below it, which
  is written exactly as shown.
- An `Assumption:` or `Bound:` line has the indentation of the declaration below it.
- N runs 1, 2, 3 with no gaps. No `Assumption:` or `Bound:` sentence appears twice.
- The four keywords appear nowhere else in the file, not even in a comment.
- Every sentence of `goals.md` is the `Goal N:` line of the same number, word for word.
  Every sentence of `world.md` is exactly one `Assumption:` line, and the reverse.
- Goal k of `factory.json` names the declaration under the `Goal k:` line. A bridge goes
  with sub-goals, and sub-goals with a bridge.

The parser, `src/spec/parse-spec.ts`, reads text and not Lean: a keyword line inside a
commented-out block reads like a real one. What binds is the doc string of the compiled
constant, which the gate takes from the auditor's `doc:<constant>` lines and holds to
these lines character for character.

Other rules for `Spec.lean`:

- It imports nothing, or `Factory` modules only.
- An assumption is never a Lean axiom. It is a field of a structure, a constructor of an
  inductive predicate, or a named hypothesis of the goals.
- No statement constant takes an implicit, instance or universe argument: the auditor
  rebuilds each expected statement from names alone.

## The names a writer file must use

Some names are fixed by the tooling. The rest come from `factory.json`, `wrong.json` and
`model.json`, and the templates use one convention for them.

Fixed:

| What | Fixed as | By |
| :-- | :-- | :-- |
| the module of a file | `Spec.lean` is `Spec`, `Certs/Q1_all.lean` is `Certs.Q1_all`, and so on | `src/component/closed-world.ts` |
| a goal's declaration | `def GoalN (h : Handler) : Prop :=`, so the statement is `<namespace>.GoalN` | `src/spec/parse-spec.ts` |
| a sub-goal's declaration | `def SubN (h : Handler) : Prop :=` | the same |
| names under `Spec` | declared in `Spec.lean` only; names under `Factory` in the kit only | the scan, and the auditor's `spec:` lines |
| the theorem that shows a goal false as written | the goal's theorem name with `_false` added | `src/gate/audit-request.ts` |
| the theorem that refutes a goal for this implementation | the goal's theorem name with `_refuted` added | the same |
| a goal's check and its tie to the goal | `Check.ok<N>` and `theorem Check.goal<N>`, declared in the module `Check`, which may import `Spec` only | the same; `src/rows/` |
| what the rows tools and the probe use of `Check` | `Check.World` (a field `calls`, and flags named after fields of `Spec.World`), `Check.allowed`, `Check.allCalls`, `Check.allResponses`, `Check.allResponses_complete`, `Check.worlds`, `Check.worlds_complete`, `Check.machine` | `src/rows/table.ts`, `src/rows/lean.ts` |
| a row's theorem | `Rows.row_<k>`, in the module `Rows`, which only the gate and `rows.ts` render; a component may not hold a `Rows.lean` | `src/rows/lean.ts` |
| the theorems of a certificate | `Certs.<question>_<switch or all>.answer_no` or `.answer_yes`, declared in the module `Certs.<question>_<switch or all>` itself | the same |
| where the model's constants are declared | the module `Model` | the same |
| what `Bridge` may import | `Spec` only, besides the kit and the toolchain | the same |

The statement each theorem must have, exactly, as the auditor compares it:

| Obligation | Theorem | Statement |
| :-- | :-- | :-- |
| `top` | `top.theorem` | `<top.statement> <implementation>` |
| `goal:<n>` | the goal's `theorem` | `<goal statement> <implementation>` |
| `goal-false:<n>` | the goal's `theorem` and `_false` | `Factory.FalseAsWritten <implementationType> <goal statement>` |
| `goal-refuted:<n>` | the goal's `theorem` and `_refuted` | `Not (<goal statement> <implementation>)` |
| `decides:<n>` | `Check.goal<n>` | `Factory.Decides <H> Check.World <C> <R> <H>.State <H>.init <H>.step Check.World.calls Check.allowed Check.ok<n> <goal statement>`, with `<H>` the `implementationType` and `<C>`, `<R>` the rows' call and answer types |
| `row:<k>`, forbidden | `Rows.row_<k>` | `Factory.Forbids <H> <C> <R> <H>.State <H>.init <H>.step <goal statement> Rows.calls_<k> Rows.answers_<k>` |
| `row:<k>`, allowed | `Rows.row_<k>` | `Factory.AllowedUpTo <H> Check.World <C> <R> <H>.State <H>.init <H>.step Check.World.calls Check.allowed <checks> Rows.bound Rows.calls_<k> Rows.answers_<k>`; `<checks>` is `Check.ok<n>` of the one goal cleared through rows, or `Factory.both Check.World <R> Check.ok<n> (…)` of all of them |
| `bridge` | `bridge.theorem` | `<bridge.statement>` |
| `wrong:<name>` | the entry's `theorem` | `Not (<statement of the entry's goal> <the entry's implementation>)` |
| `answer-no:<Q>:<switch or all>` | `Certs.<Q>_<switch or all>.answer_no` | `Factory.Machine.Never <state> <event> <machine> <bad>` |
| `answer-yes:<Q>:<switch or all>` | `Certs.<Q>_<switch or all>.answer_yes` | `Factory.Machine.Sometimes <state> <event> <machine> <bad>` |

And `top.statement` must be exactly the goals' statements joined by `∧`, in order. Lean
accepts `→ False` for `¬`, an alias, or a term written out; the audit refuses each.

The convention of the templates and of the sample:

| File | Names |
| :-- | :-- |
| `Spec.lean` | `Spec.Handler`, `Spec.GoalN`, `Spec.Goals`; with sub-goals `Spec.SubN`, `Spec.SubGoals` and `def Spec.Bridge : Prop := ∀ h : Handler, SubGoals h → Goals h` |
| `Check.lean` | `Check.World`, `Check.allowed`, `Check.okN`, `theorem Check.goalN`, and the six helpers above |
| `Bridge.lean` | `theorem Bridge.holds : Spec.Bridge` |
| `Impl.lean` | `def Impl.handler : Spec.Handler`; rules that can be switched off as `inductive Impl.Rule` and `Impl.handlerWithout (off : List Rule)` |
| `Proofs.lean` | `theorem Proofs.subN : Spec.SubN Impl.handler` |
| `Verdict.lean` | `theorem Verdict.goals_hold : Spec.Goals Impl.handler`; `theorem Verdict.goalN : Spec.GoalN Impl.handler`; where the probe refuted a goal, `theorem Verdict.goalN_refuted : ¬ Spec.GoalN Impl.handler` |
| `Wrong.lean` | `def Wrong.<name> : Spec.Handler`; `theorem Wrong.<name>_breaks_goalN : ¬ Spec.GoalN Wrong.<name>` |
| `Model.lean` | `Model.State`, `Model.Event`, `Model.machine`, `Model.without_<switch>`, `abbrev Model.<Q>` |

What a written Lean file may contain is the scan's business:
[SCAN-HOOK.md](../../SCAN-HOOK.md).

## `factory.json`

The manifest. Frozen. Type `Manifest` in `src/types.ts`; reader `src/component/factory-json.ts`.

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

| Key | Value |
| :-- | :-- |
| `factory` | `1` |
| `component` | the name of the folder the file is in |
| `implementationType` | the type every goal is stated about |
| `implementation` | the constant the goals are applied to |
| `goals` | at least one entry, each with `id`, `statement` and `theorem`; ids run 1, 2, 3 in order |
| `top` | `statement` and `theorem`: the conjunction of every goal, and its proof for the implementation |
| `bridge` | `statement` and `theorem`, or `null` when there are no sub-goals |
| `frozen` | the paths `frozen.sha256` must list: the four required files, and any written file the person wants held too |
| `requireWrongVersionPerGoal` | when `true`, the proof gate is red unless every goal is broken by at least one wrong version |

Every key is required and no other key is allowed. One Lean name is used in one place only.

**The three JSON files a person or a writer writes are read strictly**
(`src/component/strict-json.ts`): a key written twice is a fault, because `JSON.parse`
keeps the last one without a word and a file could then show a person one value and hand
the gate another.

## `wrong.json`

The wrong versions of step 8. Written, not frozen. Type `WrongVersions`; reader
`src/component/wrong-versions.ts`. A missing file is an empty list.

```json
{
  "wrong": [
    {
      "name": "noDedupe",
      "mistake": "Forgets that the bell has already rung, so every press rings it again.",
      "implementation": "Wrong.noDedupe",
      "goal": 1,
      "theorem": "Wrong.noDedupe_breaks_goal1"
    }
  ]
}
```

| Key | Value |
| :-- | :-- |
| `name` | starts with a letter; letters, digits and underscore, at most 100 characters. It becomes the check id `wrong:<name>` |
| `mistake` | the mistake a developer would really make, on one line |
| `implementation` | a constant of the implementation type |
| `goal` | the id of the goal it breaks, a goal of `factory.json` |
| `theorem` | its statement must be exactly `Not (<goal statement> <implementation>)` |

No name and no theorem appears twice.

## `model.json`

The model of steps 10 to 12. Written, not frozen, optional. Type `ModelFile`; reader
`src/component/model-file.ts`.

```json
{
  "state": "Model.State",
  "event": "Model.Event",
  "machine": "Model.machine",
  "bounds": [
    "One bell, one button and one wire.",
    "Rings are counted up to two."
  ],
  "switches": [
    { "id": "dedupe", "kind": "rule", "sentence": "The bell rings only if it has not rung yet.", "machine": "Model.without_dedupe" }
  ],
  "questions": [
    { "id": "Q1", "sentence": "Can the bell ring twice?", "bad": "Model.Q1" }
  ]
}
```

| Key | Value |
| :-- | :-- |
| `state`, `event` | the state type and the event type |
| `machine` | the machine with every rule and assumption in place |
| `bounds` | what the model leaves out, one plain sentence each. Quoted with every answer |
| `switches` | one entry per rule or assumption that step 12 removes in turn: `id` (letters and digits; not `all` in any letter case), `kind` (`rule` or `assumption`), `sentence`, `machine` (the machine without it) |
| `questions` | at least one entry: `id` (a letter, then letters and digits), `sentence`, `bad` (a predicate on states, true of a bad state) |

No two switch ids and no two question ids differ by letter case alone: an id becomes part
of a file name. No Lean name is used twice. Everything the file names must be declared in
`Model.lean`.

`tools/model.ts`, the search tool's copy of the machine, is described in
[EVIDENCE.md](../../EVIDENCE.md#the-model-type).

## `evidence.json`

What the search tool claimed, one entry per question and machine. Generated by
`bin/evidence.ts`. **A claim, never a verdict: no gate and no report reads it.** Type
`EvidenceFile`; reader `src/evidence/evidence-file.ts`, which accepts only the one byte form
the tool writes: canonical JSON on one line and a final newline.

| Key of an answer | Value |
| :-- | :-- |
| `question` | the question's id |
| `without` | the id of the switch that was removed, or `null` for the full machine |
| `answer` | `no` or `yes` |
| `states`, `transitions` | for `no`: how many the certificate lists; `null` for `yes` |
| `trace` | for `yes`: the events as Lean terms, oldest first; `null` for `no` |
| `certificate` | the certificate file, for example `Certs/Q1_all.lean` |

## Certificate files

`Certs/<question>_<switch>.lean`, with `all` in place of the switch for the full machine.
The emitter writes exactly one of `answer_no` and `answer_yes` into each. The evidence gate
counts a theorem `Certs.<question>_<switch>.answer_no` or `.answer_yes` only when the module
`Certs.<question>_<switch>`, the file of that name, declares it, and a file whose two answers
both pass gets `unchecked`. It does not refuse other declarations in the file; the scan holds
a certificate file to the commands and proof steps of the rule `certificate-shape`, not to
these shapes. The three shapes, byte for byte,
with complete examples, are fixed in [lean/README.md](lean/README.md#certificate-files).
What they are for and why they have that shape is in
[EVIDENCE.md](../../EVIDENCE.md#the-certificate-shapes).

## `frozen.sha256`

The record that the frozen files have not changed since approval. Written by
`bin/freeze.ts` only; read by `src/frozen/frozen-file.ts`.

```
8abda32485842fd64401270a21b7e7b8d3568e54f3dd29521dc50284024de920  Spec.lean
b7fce35c5541095b86400af58c1dd0dbdae83ed4cdcbe4a0dcb8efd7295ceeea  factory.json
```

One line per file: 64 lowercase hex digits, two spaces, the path. Sorted by path, LF line
ends, a final newline, no path twice. `shasum -a 256 -c frozen.sha256` accepts the file from
the component folder, but `shasum` skips a malformed line without a word, so the gate reads
it with its own strict parser and never through `shasum`.

A folder counts as frozen when it holds a `frozen.sha256` at all, valid or not, so that a
damaged record is reported and does not drop the component out of "every frozen component".

## `readback.json`

What the reader said about each goal, how that compares with the person's sentence, what
the person chose where the two differ, and what the breaker found. Written by
`bin/read-back.ts` only; read by `src/readback/record-file.ts`.

| Key | Value |
| :-- | :-- |
| `factory` | `1` |
| `component` | the folder's name |
| `goals` | at most one reading per goal, sorted by goal |
| `findings` | the breaker's findings, with ids 1, 2, 3 in the order they were recorded |
| `checksum` | SHA-256 of the canonical JSON of the rest |

A reading:

| Key | Value |
| :-- | :-- |
| `goal` | the goal's number |
| `sentence` | the sentence of `goals.md` the reading was compared with, word for word |
| `reading` | what the reader wrote, from the Lean alone; at most 8,000 characters |
| `comparison` | `same`, `narrower`, `different` or `empty` |
| `comparedBy` | who or what proposed the comparison; `agent` unless `--by` says otherwise |
| `against` | the SHA-256 of `spec`, `goals` and `world` as they were when the reading was recorded |
| `resolution` | `null`, or the person's choice: `choice` (`keep-lean`, `change-lean` or `change-sentence`) and `by`. Always `null` while the comparison is `same` |

A finding: `id`, `goal` (a number, or `null` when it is about all goals or about the world),
`finding` (the text, at most 32,000 characters), `against`, `status` (`open`, `handled` or
`accepted`) and `by` (who marked it; `null` exactly while it is open).

What the three choices mean:

- `keep-lean`: the Lean stays. The person rewrites the sentence in `goals.md`, and the
  comment in `Spec.lean`, to say what the Lean says. Approval is blocked until a new
  read-back.
- `change-lean`: the sentence is right. The Lean goes back to the writer.
- `change-sentence`: the person rewrites the goal, and the writer translates it again.

When a goal blocks nothing is stated once, in `src/readback/blockers.ts`: it has a reading,
the reading was recorded against the `Spec.lean` that is there now, and either it was
compared as `same` with the sentence `goals.md` has now, or the person chose `keep-lean`
and the sentence has been rewritten since. A finding blocks until the person marks it.

## `rows.json`

The rows of behaviour the person answers blind before the freeze, their answers and choices,
and, once every row is answered and `rows.ts check` ran, the hint Lean's proof of each verdict
is built from. Written by `bin/rows.ts` and `bin/freeze.ts` only; read by `src/rows/record.ts`.
Sealed like `readback.json`: one byte form, a checksum of the rest.

| Key | Value |
| :-- | :-- |
| `factory` | `1` |
| `component` | the folder's name |
| `bound` | how many calls a row may hold, and how far "allowed" is checked: 1 to 8, default 4 |
| `callType`, `responseType` | the Lean names of the call and answer types; every call and answer of a row is a constructor of one of them |
| `rows` | the rows, numbered 1, 2, 3 in the order the record holds them |
| `witnesses` | the implementations, as tables of states, that show allowed rows allowed |
| `unrowed` | the goals the person approved without rows: `goal`, `by`, `draft`, one entry per goal, in order |
| `checksum` | SHA-256 of the canonical JSON of the rest |

A row: `id`; `origin` (`generated` or `person`); `world`, a list of `[flag, value]`; `calls`
and `answers`, one answer per call; `answer`, `null` or `says` (`allowed` or `forbidden`),
`by` and `draft` (true for an agent's answer in a draft or a rehearsal); `resolution`, `null` or
the person's choice after a mismatch with Lean: `choice` (`keep-lean`, `change-lean` or
`change-sentence`), `leanSaid` (Lean's verdict the choice was about), `by` and `draft`; and
`lean`, `null` or the hint: `forbidden` with the `goal`, the length `prefix` of the part of the row
that breaks it, its `world`, and `next` when the row is forbidden through one more call;
`allowed` with the number of its `witness`; or `undecided`.

**Blind.** While a row is unanswered the record holds no hint and no witness; the reader refuses
one that does. `generate` and `add` take every hint and witness out; `check` writes them only once
every row is answered. Why a row was picked is never written, and generated rows are numbered in
an order fixed by their words, not by the order they were picked in.

**The answer that counts** is the person's, or after `keep-lean` the verdict Lean gave when they
chose (`leanSaid`), never a later one: a goal changed after the choice is a mismatch again.

## `approval.json`

Who approved, the hash of every frozen file at that moment, and what was approved from.
Written by `bin/freeze.ts` only, next to `frozen.sha256`; read by `src/readback/approval.ts`.

| Key | Value |
| :-- | :-- |
| `factory` | `1` |
| `component` | the folder's name |
| `approvedBy` | the name given to `--approved-by`, as given; at most 100 characters |
| `frozen` | the entries of `frozen.sha256`: `path` and `sha256`, sorted by path |
| `goals` | one entry per goal, in order: the frozen `sentence`, and the `reading` it was approved beside, in the form it has in `readback.json` |
| `findings` | the breaker's findings as they stood |
| `rows` | the rows part of `rows.json` as the freeze's own check of the rows left it: `bound`, `callType`, `responseType`, `rows` with Lean's hints, `witnesses`, `unrowed`. Required: a record from before rows is refused |
| `checksum` | SHA-256 of the canonical JSON of the rest |

The sample `bell` is frozen as a draft. Its `approvedBy` is
`sample draft, no person approved it`, its readings were written by the agent that wrote the
Lean, and its 14 rows were answered by an agent, each answer and choice marked as a draft. No
person approved it.

### The checksum is not a signature

`readback.json` and `approval.json` have one byte form: keys sorted at every level, two
spaces of indentation, a final newline, and the `checksum` key. The readers accept only
that form (`src/readback/sealed-json.ts`).

The checksum catches an edit made by hand, or by a script that changes one word: the file
no longer matches and is refused with a clear line. **It is not a signature.** Anyone who
can run this code can compute a matching checksum. That a record says what happened rests
on the two tools being its only writers, which the guard holds agents to, and on version
control. The same is true of `frozen.sha256`: it sits beside the files it records.

While a writing command runs, the folder briefly holds `.readback.lock` and a draft named
`.<record>.draft`. Both are dot-entries. A command that was killed can leave the lock
behind; the next command says so and names the file to delete.

## `lakefile.toml`

One text, generated by `renderLakefile` in `src/component/lakefile.ts` from the component's
name and the Lean modules present. The gate requires the file in the folder to be byte for
byte that text and never uses it: it writes its own into its build tree. For a component
named `bell` with the six proof modules and no model:

```toml
name = "component-bell"
defaultTargets = ["Component"]

[[require]]
name = "factory"
path = "../../factory/lean"

[[lean_lib]]
name = "Component"
roots = [
  "Bridge",
  "Impl",
  "Proofs",
  "Spec",
  "Verdict",
  "Wrong",
]
weakLeanArgs = ["-M", "4096"]
```

The package is `component-<name>`, the library `Component`, and each Lean process is capped
at 4,096 MB. Write it again with `make lakefile COMPONENT=<name>` whenever a Lean file is
added or removed. It is for an editor and for a build in place, which is for development
only and never a verdict.

## `connect/table.json` and `Table.lean`

Step 13, the cheapest tie: one data file that the Lean files and the production code both
read. Reader `src/connect/table-format.ts`; generator `src/connect/table-lean.ts`; loader for
production code `src/connect/load-table.ts`.

```json
{
  "table": 1,
  "enums":   [ { "name": "Call", "values": ["press", "noise"] }, { "name": "Response", "values": ["ring", "silent"] } ],
  "inputs":  [ { "name": "call", "type": "Call" }, { "name": "rung", "type": "bool" } ],
  "outputs": [ { "name": "response", "type": "Response" } ],
  "rows":    [ { "input": { "call": "press", "rung": false }, "output": { "response": "ring" } } ],
  "fallback": { "response": "silent" }
}
```

- Every key is required and no other key is allowed. `table` is `1`.
- A column's type is `bool`, `nat` or the name of an enum listed in `enums`. Every enum is
  the type of some column.
- An enum name starts with a capital letter; a column name and a value start with a small
  letter; each holds letters and digits only, at most 64 characters, and is not a word Lean
  or the scan reserves.
- A row gives every input column and every output column a value of its type. No two rows
  have the same input. There is at least one input column, one output column and one row.
- `fallback` is the outcome when no row matches: every output column, or `null`.
- Limits: 32 enums, 128 values in an enum, 16 columns on each side, 1,024 rows.

`node factory/bin/connect.ts table <component>` writes `Table.lean`: no import; in
`namespace Table` one inductive type per enum, the structures `Input`, `Output` and `Row`,
`def rows : List Row`, and `def fallback : Output` when the table has one. The one option
in it is `set_option maxRecDepth` above `rows`. The gate's `table` check requires
`Table.lean` to be byte for byte that text.

What the tie does not show: that any Lean file uses `Table.rows`, that the production code
reads the same file, or what either side does with a row.

## `connect/observed.json` and `Observed.lean`

Step 13, the observed step: production's own decision code, run by a harness through an
abstraction a person approves, and the goals proven of the table it observed. The harness is
`bin/observe.ts` with `src/observe/observe.ts` (the search) and `src/observe/run.ts` (git, the
hashes, the re-run); the reader and the one writer of the file are
`src/connect/observed-format.ts`; the generator of `Observed.lean` is
`src/connect/observed-lean.ts`; the connect gate's `observed` check is
`src/connect/observed-check.ts`. [GATE.md](../../GATE.md#the-connect-gate-and-the-observed-re-run)
says how the parts fit and what each one shows.

**The adapter** is a TypeScript file that default-exports `defineAdapter({…})` (type `Adapter`
in `src/observe/observe.ts`): production's own `init` and `step`, imported, never copied; `alpha`,
from a production record to an abstract state (a flat object of booleans, whole numbers and
short words) and from a response to a constructor name of the Spec's response type; `gamma`,
from an abstract state to one or more production records and from a call to one or more
messages; `calls`, every constructor of the Spec's call type in Lean's order; `views`, every
other field of the handler with its type (`bool`, `nat`, `ctor`); `traces`, histories to replay;
`historyDepth`, 1 to 64, required: every history up to that many calls runs on production from
its initial record; and `maxStates`. The sample's is `components/bell/connect/production/alpha.ts`.

**The search.** Breadth first from α of production's initial record, states in id order and
calls in the adapter's order, so the same production gives the same file. Every record of γ(a)
runs with every message of γ(c), each twice; all must give the same α of the next record and
the same response, or all throw the same error (a row that `throws`). Otherwise no file is
written: the abstraction hides state, or the step is not deterministic. Then the traces and
every history up to the depth, from production's own initial record, must follow the table.
Inputs pass through `structuredClone`, so production cannot change the harness's records.

**The file**, version 1, in one byte form only: the top level over several lines, each state,
row and trace on one line of canonical JSON (keys sorted), a final newline. The reader renders
what it parsed and refuses any other bytes. Every key is required, none other is allowed, and a
key written twice is refused. The sample's:

```json
{
"observed": 1,
"component": "bell",
"production": {"alpha":"826a12ab7c2c2a604932fcbc1610147b9de89e2d7381c4d39c84a124738b919a","commit":null,"harness":"<sha256>"},
"calls": [{"concretizations":2,"name":"press"},{"concretizations":1,"name":"noise"}],
"views": [{"name":"rung","type":"bool"}],
"states": [
{"abstract":{"rung":false},"concretizations":2,"id":0,"views":{"rung":false}},
{"abstract":{"rung":true},"concretizations":2,"id":1,"views":{"rung":true}}
],
"rows": [
{"call":"press","next":1,"response":"ring","state":0},
{"call":"noise","next":0,"response":"silent","state":0},
{"call":"press","next":1,"response":"silent","state":1},
{"call":"noise","next":1,"response":"silent","state":1}
],
"traces": [
{"calls":["press","press"],"responses":["ring","silent"],"source":"Wrong.noDedupe_breaks_goal1","states":[1,1]}
],
"histories": {"depth":6,"runs":252}
}
```

(The sample's file names four traces, and `harness` is the SHA-256 described below.)

| Key | Rule |
| :-- | :-- |
| `observed` | `1` |
| `component` | the component's name |
| `production` | `commit`: 40 lowercase hex digits, or `null` when no commit was recorded (no repository around the adapter, or one with no commit yet); `harness`: SHA-256 over the listing `<sha256>  <path>` of `src/connect/observed-format.ts`, `src/observe/observe.ts`, `src/observe/run.ts` and `src/util/stable-json.ts`; `alpha`: SHA-256 of the adapter file |
| `calls` | 1 to 64, each `name` (a word: a small letter, then letters and digits, at most 64, not a word Lean or the scan reserves) and `concretizations` from 1 up; unique |
| `views` | 0 to 16, each `name` (a word, not `init` or `step`) and `type` (`bool`, `nat`, `ctor`); unique |
| `states` | 1 to 1,000; `id` runs 0, 1, 2; `abstract` a flat object of at most 32 fields, each a boolean, a whole number or a word of letters, digits and `_ . : -`, at most 64; no two alike; `views` exactly the view names with values of their type; `concretizations` from 1 up. `states[0]` is production's initial record |
| `rows` | exactly one per state and call, by state then by call order, at most 4,000: `{state, call, next, response}`, or `{state, call, throws}` where production threw (a partial step) |
| `traces` | at most 256: `source` (one line, at most 200 characters), `calls` (1 to 1,024 calls), `responses`, `states`, of equal lengths |
| `histories` | `depth` 1 to 64, `runs` from 1 up: every history up to `depth` calls ran on production, `runs` steps in all |

**`Observed.lean`** is generated by `node factory/bin/connect.ts observed <component>`
from the file and `factory.json`'s `implementationType`: a header that names the commit (or
says that none was recorded), the harness and the abstraction; `import Spec`; in
`namespace Observed`, `inductive State` with one constructor `s<i>` per abstract state,
`deriving DecidableEq`, and `def handler : <implementation type>` with `State`, `init := .s0`,
`step` as a `match` with one arm per row and no wildcard, and one `match` per view. Calls,
responses and constructor values are written `.name`, so Lean elaborates them against the
Spec: a wrong name, a missing field or a missing row does not compile. A row that `throws`
gives no total handler, and the generator refuses it.

**`ObservedProofs.lean`** is the writer's, one theorem per goal:

```
theorem ObservedProofs.goal<n> : <goal statement> Observed.handler
theorem ObservedProofs.goal<n>_broken : Not (<goal statement> Observed.handler)
```

the second in place of the first for a goal production's step breaks. The connect gate asks for
exactly these names, in that module.

**`connect/alpha.sha256`** is one line, `<sha256><2 spaces><adapter path>` and a newline, as
`shasum -a 256` prints it from the workspace folder. `factory.json` must list it under `frozen`;
the `observed` check compares it with `production.alpha`. Without `--adapter`, `observe.ts`
runs the adapter this file names, read from the workspace folder, and before an approval
`connect/production/alpha.ts` of the component.

Limits not built: more than 1,000 abstract states or 4,000 rows, and calls that carry data.

## Contract tests

Step 14. A contract test is a file `connect/contracts/<name>.test.ts` whose first line is

```
// Assumption: <sentence>
```

with the sentence word for word as an `Assumption:` line of `Spec.lean`, and an LF line
end. `node factory/bin/connect.ts contracts <component>` lists each assumption with
the test files that name it and exits 1 when one has none.

A listing shows that a file exists. It does not show that the file tests the sentence, that
it was ever run, or that the real service passed it. Contract tests run against the real
service; nothing in the kit runs them, and the gate never does.

## The verdict file

What `gate.ts --json <file>` writes. Type `Verdict` in `src/types.ts`; written by
`src/gate/verdict.ts`; read strictly by `src/report/verdict-file.ts`. One JSON object with
sorted keys and a final newline, with exactly eleven keys, and for the connect gate a twelfth,
`observed`:

| Key | Value |
| :-- | :-- |
| `factory` | `1` |
| `component` | the component's name |
| `gate` | `proof`, `evidence` or `connect` |
| `verdict` | `green` or `red` |
| `level` | `standard` or `paranoid` |
| `checks` | the check lines in order, each `id`, `ok`, `detail` |
| `goals` | proof gate: `id` and `status` (`proven`, `false as written` or `unproven`) per goal |
| `wrong` | proof gate: `name`, `goal` and `proven` per wrong version |
| `answers` | evidence gate: `question`, `without` and `answer` (`no`, `yes` or `unchecked`) per question and machine |
| `observed` | connect gate only: `goal` and `status` (`holds`, `broken` or `unproven`) per goal |
| `lean` | the Lean version the gate ran |
| `inputs` | SHA-256 over the sorted list of `<sha256><2 spaces><label>` lines of every file the gate read |

The check ids, their order and what each means are in
[GATE.md](../../GATE.md#the-checks-in-order). The make gate goals write the file to
`<transient>/verdicts/<component>.<gate>.json`.

## The auditor request

The gate builds one JSON request per run from the manifest files, the modules it compiled
and the keyword lines of `Spec.lean`, and the auditor answers one JSON line per check.
The request format, the check ids, the output and the exit codes are fixed in
[audit/README.md](audit/README.md); the TypeScript type is `AuditRequest` in `src/types.ts`
and the builder is `src/gate/audit-request.ts`. With `gate.ts --keep`, the request of a run
is `request.json` in the kept tree.

## `kit.sha256`

The record of the kit's own Lean files, in the format of `frozen.sha256`, with paths
relative to this directory. It lists every `*.lean` and `lakefile.toml` under `lean/`,
`audit/` and `src/gate/lean/`. Written by `bin/kit-freeze.ts`; read by the gate's `kit`
check ([GATE.md](../../GATE.md#the-kit-hash-and-make-kit-freeze)).

## `REPORT.md`

Generated by `bin/report.ts` from verdict files and the component's own files, never from
an agent's claim. Its sections, in order: `# Report: component <name>`, `## Verdicts`,
`## Problems in the component's files` (only when there are any), `## Goals`,
`## Wrong versions`, `## Trust list`, `## Answers in the model`,
`## What holds up each answer`, `## Production's step, as observed` (only for a component that
holds an observed step), `## What was not checked`. The same files give the same
bytes. A report never says more than its verdict files: a verdict that does not fit the
component's files as they are now is not used, and every goal is then listed as unproven. A
verdict whose own lines contradict each other is not used either, and a goal or an answer
that its own audit line contradicts is lowered to unproven or unchecked.

The model's sections name the Lean constant beside every sentence of `model.json` (the
question `Q1`, Lean predicate `Model.Q1`; the rule `dedupe`, Lean machine
`Model.without_dedupe`) and word each answer about those names, because the sentences are
not checked against them. Every string from a file or a verdict is one code span, with
control characters, C1 controls and every character that hides or reorders text written as
`\u{hex}`.

## The tools

Run them from `workspace/`. Every tool exits 0 for pass or green, 1 for fail or red, 2 for
a usage error or "could not run". A tool that needs an argument prints its usage line
when it gets none. Every tool that takes a component also takes `--components-dir <dir>`,
which reads the component from `<dir>/<component>`.

| Tool in `bin/` | Usage | Exit 0 | Exit 1 | Exit 2 |
| :-- | :-- | :-- | :-- | :-- |
| `gate.ts` | `gate.ts <proof\|evidence\|connect> <component> [--paranoid] [--json <file>] [--components-dir <dir>] [--keep]` | `VERDICT green` | `VERDICT red` | usage; no such component; the gate could not run |
| `build.ts` | `build.ts <component> [--components-dir <dir>] [--keep]` | every module compiles: `BUILD ok` | the scan refuses a file, or a file does not compile | usage; no such component; the toolchain or the kit is not in order |
| `kit-freeze.ts` | `kit-freeze.ts [--check]` | `kit.sha256` written, or already current | `--check` found a difference; a kit file cannot be read | usage |
| `scan.ts` | `scan.ts [--class frozen\|written\|generated\|auto] <file>...` | no finding | at least one finding | usage; a file that is not UTF-8 text |
| `check-spec.ts` | `check-spec.ts <component> [--components-dir <dir>]` | `CHECK-SPEC pass` | `CHECK-SPEC fail (N problems)` | usage; no such component |
| `lakefile.ts` | `lakefile.ts <component> --check\|--write [--components-dir <dir>]` | the file is the generated text, and the folder holds nothing it may not | the file differs or is missing (`--check`); the folder holds something it may not | usage; no such component |
| `new-component.ts` | `new-component.ts <name> [--components-dir <dir>]` | the folder was created with an empty `goals.md` and `world.md` | refused: something is there already | usage; not a component name; the folder could not be made |
| `read-back.ts` | seven forms, below | done, or nothing blocks approval | refused, or something blocks approval | usage; no such component; a file that cannot be read or written |
| `freeze.ts` | `freeze.ts <component> --approved-by <name> [--draft-answers] [--components-dir <dir>]`; `freeze.ts <component> --thaw --approved-by <name> [--components-dir <dir>]` | frozen, or thawed | refused; every refusal says who acts next | usage; no such component; the records could not be written |
| `rows.ts` | seven forms, below | done, or every goal is clear | refused, or something blocks; every such line says who acts next | usage; no such component; a file that cannot be read or written |
| `probe.ts` | `probe.ts <component> [--bound <k>] [--handler <LeanName>]... [--keep] [--components-dir <dir>]` | no counterexample for the implementation | the implementation breaks a goal; a counterexample did not check; the probe could not run on the component's files | usage; no such component |
| `ask.ts` | `ask.ts <component> --question <id> [--without <switch>] [--max-states <n>] [--components-dir <dir>]` | an answer was printed | no answer the tool stands behind | usage; no such component, question or switch; no model |
| `evidence.ts` | `evidence.ts <component> [--max-states <n>] [--components-dir <dir>]` | every certificate and `evidence.json` written | nothing written, or a file could not be written | usage; no such component; no model |
| `connect.ts` | `connect.ts table <component> [--check] [--components-dir <dir>]`; `connect.ts observed <component> [--check] [--components-dir <dir>]`; `connect.ts contracts <component> [--components-dir <dir>]` | pass | an invalid table; a stale `Table.lean`; an invalid observed step; a stale `Observed.lean`; an abstraction nobody approved; an assumption with no contract test; a test that names no assumption | usage; no such component |
| `observe.ts` | `observe.ts <component> [--adapter <file>] [--check] [--components-dir <dir>]` | `connect/observed.json` written; with `--check`, `OBSERVED-RERUN pass` | a finding: the abstraction hides state, a step that is not deterministic, a dirty or changed production folder, a recorded commit that is not there; with `--check`, bytes that differ: `OBSERVED-RERUN fail` | usage; no such component; no adapter; git cannot be run |
| `trust-list.ts` | `trust-list.ts <component> [--components-dir <dir>]` | the list was printed | `Spec.lean` is missing or off its grammar | usage; no such component |
| `report.ts` | `report.ts <component> --proof <verdict.json> [--evidence <verdict.json>] [--connect <verdict.json>] [--rerun <file>] [--stdout] [--components-dir <dir>]` | the report was made and is clean | the report was made and says that something is red, missing, unusable or stale | usage; no such component; the report could not be written |
| `check-claims.ts` | `check-claims.ts <file>...` | `CLAIMS pass` | `CLAIMS fail` | usage; a file that cannot be read |
| `run-tests.ts` | `run-tests.ts <root> <dir>... [--skip <dir>]... [--one-process \| --files-at-once <n>] [--shard <i>/<n>]` | `TESTS PASS`: at least one test passed and none failed | `TESTS FAIL`, also when no test ran or every test was skipped, and so also for a part (`--shard`) with no file in it | usage |
| `guard.ts` | `guard.ts [--workspace <dir>]`, the hook input on stdin | answered, or nothing to say | the guard failed | the input is not a hook input: the call is refused |
| `debug-guard.ts` | `debug-guard.ts [--agent <role>] [--mode <permission mode>] [--cwd <dir>] [--workspace <dir>] --tool <Tool> <path or command>` | the trace was printed | | usage |
| `scan-edited-file.ts` | `scan-edited-file.ts [--workspace <dir>]`, the hook input on stdin | the input was read; a block is one JSON object | the input is not JSON | usage |

The forms of `read-back.ts`:

```
read-back.ts bundle  <component>
read-back.ts save    <component> --answer <file>
read-back.ts record  <component> --goal <N> --reading <file> --comparison same|narrower|different|empty [--by <who>]
read-back.ts resolve <component> --goal <N> --choice keep-lean|change-lean|change-sentence --by <name>
read-back.ts resolve <component> --finding <K> --choice handled|accepted --by <name>
read-back.ts breaker <component> --finding <file> [--goal <N>]
read-back.ts status  <component> [--readings]
```

`bundle` writes `<transient>/readback/<component>/Spec.lean`, the Lean with every comment
removed so that the reader never sees the person's wording, and a `README.md` beside it.

The forms of `rows.ts`:

```
rows.ts generate <component> [--bound <n>] [--per-goal <k>]
rows.ts ask      <component>
rows.ts add      <component> --row "<flags>; <calls> -> <answers>" --by <name>
rows.ts answer   <component> --row <k> --says allowed|forbidden --by <name> [--draft]
rows.ts check    <component>
rows.ts resolve  <component> --row <k> --choice keep-lean|change-lean|change-sentence --by <name> [--draft]
rows.ts resolve  <component> --goal <N> --choice without-rows --by <name> [--draft]
```

`generate` builds `Spec` and `Check` in a scratch tree, after the scan, and has a kit-written
driver, run with `lean --run` there, print every history of at most n calls (default 4, at most 8)
with each goal's check on every list of answers; it picks the rows from that table in memory and
adds them to `rows.json`, unanswered. Per goal with a check, at most `--per-goal` rows (default 6):
the shortest behaviour it forbids, an allowed near miss of it, a row forbidden only through a
shorter part of it, longer histories that repeat its call, and a forbidden near miss of one; once,
every behaviour of one call. A goal with no `Check.ok<N>` gets a `note goal <N> …` line and no row.
It refuses a flag of `Check.World` that is not a field of `Spec.World`. `ask` prints each
unanswered row as a question, and nothing else. `check` decides nothing while a row is
unanswered; then Lean decides every row in a scratch tree (`Rows.lean`, rendered there) and the
tool compares, row by row, and applies the clearing rule (`src/rows/coverage.ts`): per goal a row
it forbids and an allowed row one call or one answer away, every behaviour of one call Lean
decides answered in agreement, no disagreement left without the person's choice. It ends in
`ROWS clear: …` or `ROWS blocked (<n>)`. `resolve --goal` is refused for a goal `Check.lean` has a
check for.

`probe.ts` builds `Spec`, `Check`, `Impl` and `Wrong` in a scratch tree, after the scan, and has a
kit-written driver walk every history up to k calls (default 6, at most 16) for each goal with a
check, on `Impl.handler`, on `Impl.handlerWithout [r]` for each rule, on each wrong version and on
each `--handler`. Each first failing history is compiled as
`Factory.not_of_check Check.goal<N> <implementation> <world> (by decide +kernel) (by decide +kernel)`
and printed with that proof only once Lean accepted it. "No counterexample up to k calls" is the
tool's claim; no gate and no report reads the probe's output. Its last line starts with `PROBE`
and names who acts next: the writer for a refuted implementation or a wrong version nothing
breaks, the person for a rule that holds up no goal.

`save` splits the reader's whole answer into `<transient>/readings/<component>/goal-<N>.txt`, one
file per goal, each ending in the answer's closing `Gaps:` line, and prints the `record` line of
each goal. It records nothing, and it refuses an answer whose blocks are not the goals of
`factory.json` in order, or that has text before the first `Goal <N>` line or after the `Gaps:`
line. `record` refuses `--comparison same` for a reading that says `Guarantees: not readable` or
`Empty: suspected`, or whose `Gaps:` line names a name the goal uses, in its own declaration or
in one it reaches (`src/readback/reading-check.ts`).

What each tool writes:

| Tool | Writes |
| :-- | :-- |
| `gate.ts`, `build.ts` | a tree under `<transient>/build/`, removed afterwards; `gate.ts` also the `--json` file |
| `kit-freeze.ts` | `kit.sha256` |
| `lakefile.ts --write` | `lakefile.toml` of the component |
| `new-component.ts` | a new component folder |
| `read-back.ts` | `readback.json`; `bundle` writes under `<transient>/readback/`, `save` under `<transient>/readings/` |
| `rows.ts` | `rows.json` (not `ask`); `generate`, `add` and `check` a scratch tree under `<transient>/build/`, removed afterwards |
| `freeze.ts` | `rows.json`, `approval.json` and `frozen.sha256`, and a scratch tree for the rows, removed afterwards; `--thaw` removes `frozen.sha256` and `approval.json` |
| `probe.ts` | a scratch tree under `<transient>/build/`, removed afterwards (kept with `--keep`) |
| `evidence.ts` | `Certs/*.lean` and `evidence.json`; it removes certificate files that belong to no answer |
| `connect.ts table` | `Table.lean` |
| `connect.ts observed` | `Observed.lean` |
| `observe.ts` | `connect/observed.json`; with `--check`, nothing. It runs production's code, through the adapter, in its own process |
| `report.ts` | `REPORT.md`, unless `--stdout` |
| every other tool | nothing |

### The make goals

`make help` lists them. Each starts one of the tools above; the `makefile` decides nothing.

| Goal | Runs |
| :-- | :-- |
| `init` | `npm install` |
| `typecheck` | the TypeScript compiler, then `TYPECHECK pass` |
| `test` | `run-tests.ts` over every test outside `tests/lean` |
| `test-lean` | `run-tests.ts` over each folder under `tests/lean`, `JOBS` at a time (default 4). `AREA=<area>` runs one, and `SHARD=<i>/<n>` together with it runs one part of that area's files. The last line is `TEST-LEAN pass: …` or `TEST-LEAN fail: <areas>`; a pass of one part says `shard <i>/<n> only` there |
| `claims` | `check-claims.ts` over the documents, commands, agents and reports that exist |
| `new COMPONENT=<name>` | `new-component.ts` |
| `build COMPONENT=<name>` | `build.ts` |
| `check-spec COMPONENT=<name>` | `check-spec.ts` |
| `lakefile COMPONENT=<name>` | `lakefile.ts --write` |
| `read-back COMPONENT=<name>` | `read-back.ts bundle` |
| `freeze COMPONENT=<name> APPROVED_BY=<name> [DRAFT=1]` | `freeze.ts --approved-by`, with `--draft-answers` for `DRAFT=1` |
| `evidence COMPONENT=<name>` | `evidence.ts`, then `lakefile.ts --write` |
| `factory-proof-gate COMPONENT=<name> [PARANOID=1]` | `gate.ts proof`, with `--json <transient>/verdicts/<name>.proof.json` |
| `factory-evidence-gate COMPONENT=<name> [PARANOID=1]` | `gate.ts evidence`, with `--json <transient>/verdicts/<name>.evidence.json` |
| `factory-connect-gate COMPONENT=<name> [PARANOID=1]` | `gate.ts connect`, with `--json <transient>/verdicts/<name>.connect.json` |
| `observed-rerun COMPONENT=<name>` | `observe.ts <name> --check` |
| `factory-component-gates` | for every frozen component the proof gate, the evidence gate where there is a `model.json`, and the connect gate and `observed-rerun` where there is a `connect/observed.json`, the gates with `PARANOID=1`, each under a heading `=== <part>: <name> ===`. The last line is `COMPONENT GATES green: …` or `COMPONENT GATES red: <parts>`. The final gate without the tests, and the one goal for every component the gate agent may run |
| `factory-final-gate` | `typecheck`, `test`, `test-lean`, and beside `test-lean` the same gates and re-runs as `factory-component-gates`, under headings that add ` (run beside test-lean)`. The last line is `FINAL GATE green: …` or `FINAL GATE red: <parts>`. On the arm64 Mac it took 8 min 16 s run by an agent, and 9 min 44 s and 10 min 13 s run by the main session; an agent's Bash command stops at 10 minutes, so CI and the person run it, never an agent |
| `report COMPONENT=<name> [PARANOID=1]` | the proof gate, the evidence gate when the component has a `model.json`, and the connect gate and `observe.ts --check` when it has a `connect/observed.json`, into a folder of its own; then `report.ts` with exactly those files |
| `kit-freeze` | `kit-freeze.ts` |

A goal that needs a component and gets none stops with
`*** <goal> needs a component: make <goal> COMPONENT=<name>.  Stop.` and exit code 2. make
turns every failed recipe into exit code 2, so read the line the tool printed.

## Fault lists

What each check prints when it fails. Each line below was produced by planting one fault
in a copy of the sample `bell` and running the kit's own check on it, so the wording is
the code's. `N problems; first: …` stands in front when a check found more than one.

### The gate's checks

| Check | Fault planted | The line |
| :-- | :-- | :-- |
| `toolchain` | another pin in `lean-toolchain` | `FAIL toolchain lean-toolchain is not exactly "leanprover/lean4:v4.36.0" and a newline` |
| | another Lean answers | `FAIL toolchain lean --version does not start with "Lean (version 4.36.0, "` |
| | the right version, another commit | `FAIL toolchain lean --version does not name commit 611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9` |
| | another Lake answers | `FAIL toolchain lake --version is not "Lake version 5.0.0-src+611c117 (Lean version 4.36.0)"` |
| `kit` | one byte changed in a kit file | `FAIL kit lean/Factory/Statements.lean has changed since the kit was frozen` |
| | a kit file removed | `FAIL kit audit/Auditor/Flags.lean is listed in kit.sha256 and is not there (or is not a kit source file)` |
| | a Lean file added to the kit | `FAIL kit lean/Factory/Extra.lean is not listed in kit.sha256` |
| | the record removed | `FAIL kit factory/kit.sha256 is missing` |
| `layout` | a symlink | `FAIL layout symlink: Other.lean` |
| | an unknown file | `FAIL layout unknown file: notes.txt` |
| | an unknown folder | `FAIL layout unknown folder: scratch/` |
| | `lakefile.lean` | `FAIL layout lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): lakefile.lean` |
| | a `lean-toolchain` | `FAIL layout a component has no lean-toolchain (the only one is the workspace's): lean-toolchain` |
| | another `.lean` file | `FAIL layout a .lean file outside the allowed set: Extra.lean` |
| | `lakefile.toml` removed | `FAIL layout lakefile.toml is missing` |
| | `lakefile.toml` edited | `FAIL layout lakefile.toml differs from the generated text` |
| `manifest` | `factory.json` removed | `FAIL manifest 2 problems; first: factory.json is missing` |
| | a key written twice | `FAIL manifest 2 problems; first: factory.json is not strict JSON: duplicate key "factory" in the top-level object at line 3, column 3` |
| | an unknown key | `FAIL manifest 2 problems; first: factory.json: note is an unknown key` |
| | another component's name | `FAIL manifest 2 problems; first: factory.json: component is "gong" but the folder is "bell"` |
| | a goal id out of order | `FAIL manifest 2 problems; first: factory.json: goals[1].id must be 2 (goal ids run 1, 2, 3 in order), found 3` |
| | `frozen` without `Spec.lean` | `FAIL manifest 2 problems; first: factory.json: frozen must list Spec.lean` |
| | `wrong.json` names a goal that is not there | `FAIL manifest wrong.json: wrong[1].goal is 7, and factory.json has no goal 7` |
| | the evidence gate, no `model.json` | `FAIL manifest model.json is missing: the evidence gate has no question to check` |
| | a switch called `all` | `FAIL manifest model.json: switches[0].id may not be "all": "all" names the full machine` |
| `frozen` | the record removed | `FAIL frozen frozen.sha256 is missing: the component is not frozen` |
| | a goal file edited | `FAIL frozen goals.md has changed since it was frozen` |
| | a frozen file removed | `FAIL frozen world.md is missing` |
| | a line dropped from the record | `FAIL frozen frozen.sha256 does not list "world.md", which factory.json freezes` |
| | a line added to the record | `FAIL frozen frozen.sha256 lists Impl.lean, which factory.json does not freeze` |
| | `factory.json` unreadable | `FAIL frozen not run: manifest failed` |
| `approval` | the file removed | `FAIL approval approval.json is missing: nobody approved these goals` |
| | one word changed by hand | `FAIL approval approval.json: the checksum does not match the content, so something other than freeze.ts changed the file` |
| | the file written in another layout | `FAIL approval approval.json is not byte for byte what freeze.ts writes` |
| | a goal edited in `goals.md` and `Spec.lean`, and `frozen.sha256` hashed again by hand | `FAIL approval approval.json and frozen.sha256 do not list the same files with the same hashes` |
| | a row's frozen answer flipped by hand, with a fresh checksum | `FAIL approval approval.json: row 9 was answered against Lean's verdict and the person made no choice about this verdict` |
| `sentences` | a goal reworded in `goals.md` only | `FAIL sentences goals.md line 1: goal 1 is not word for word the "Goal 1:" line of Spec.lean (line 49); they first differ at character 16` |
| | a promise added to `world.md` | `FAIL sentences world.md line 4: no "Assumption:" line of Spec.lean says this word for word` |
| | an assumption added to `Spec.lean` | `FAIL sentences Spec.lean line 44: this "Assumption:" sentence is not a line of world.md` |
| | a heading in `goals.md` | `FAIL sentences goals.md line 1 is not a goal line "<number>. <sentence>"` |
| | a keyword in a plain comment | `FAIL sentences Spec.lean line 9: "Goal 1:" is not written as a one-line doc comment "/-- Goal 1: <sentence> -/"` |
| | the manifest pairs goal 1 with another statement | `FAIL sentences factory.json: the statement of goal 1 is Spec.GoalX, but the "Goal 1:" line of Spec.lean (line 49) is above Spec.Goal1` |
| `scan` | `sorry` in a proof | ``FAIL scan Proofs.lean:21:3 sorry Remove `sorry`: finish the proof, or report the goal as unproven and say what blocks it. A proof with a hole never passes the gate.`` |
| | a file that is not UTF-8 | `FAIL scan Wrong.lean:1:1 lexical the file is not valid UTF-8` |
| `table` | `Table.lean` without its source | `FAIL table Table.lean exists but connect/table.json does not: a generated file without its source (restore the JSON or delete Table.lean)` |
| | the source without `Table.lean` | `FAIL table Table.lean is missing: run connect.ts table for this component` |
| | `Table.lean` edited by hand | `FAIL table Table.lean is not the text connect/table.json generates (first difference at line 1): run connect.ts table for this component` |
| `build` | a proof that does not compile | `FAIL build 2 errors; first: Proofs.lean:20:0: error: Not a definitional equality: the left-hand side 1 is not definitionally equal to the right-hand side 2` |
| | a wrong successor number in a certificate | ``FAIL build 1 error; first: Certs/Q1_all.lean:15:78: error: Tactic `decide` proved that the proposition Factory.checkNever Model.machine Model.Q1 cert = true is false`` |
| | the scan refused a file | `FAIL build not run: scan failed` |
| | a starter folder | `FAIL build the component folder holds no Lean module for this gate to compile` |
| `audit`, `kernel` | the build failed | `FAIL audit not run: build failed`, `FAIL kernel not run: build failed` |
| `obligation:wrong:<name>` | `wrong.json` names a theorem that is not there | `FAIL obligation:wrong:noDedupe no constant Wrong.noDedupe_breaks_goal9 in the compiled modules` |
| | `wrong.json` says the wrong version breaks another goal | ``FAIL obligation:wrong:noDedupe its type is `Not (Spec.Goal1 Wrong.noDedupe)`, expected exactly `Not (Spec.Goal2 Wrong.noDedupe)` `` |
| `goals` | any check above failed that is not one theorem's own line | `FAIL goals not established: the check frozen failed, and no theorem counts on that ground` |
| `wrong-versions` | a wrong version without its theorem, in a component that requires one per goal | `FAIL wrong-versions wrong version noDedupe is not proven to break goal 1; goal 1 is broken by no wrong version, and factory.json requires one for every goal` |
| `obligation:decides:<n>` | `Check.goal1` stated for goal 2's check and goal 2 | ``FAIL obligation:decides:1 its type is `… Check.ok2 Spec.Goal2`, expected exactly `… Check.ok1 Spec.Goal1` `` |
| `obligation:row:<k>` | the flag `pressed` of `Check.World` renamed, so a frozen row's world no longer compiles | `FAIL obligation:row:2 no constant Rows.row_2 in the compiled modules` |
| `rows` | goal 1 weakened to "at most once" after the freeze, with both records forged around it | `FAIL rows 3 problems: row 2 "pressed; press, press -> silent, ring": sample draft, no person answered it, an agent's draft, answered allowed at the freeze and kept the Lean's forbidden, and Lean no longer shows it forbidden by goal 1 (Rows.lean:…); …` |
| `obligation:answer-no:<Q>:<switch>` | the full machine's answer moved into another certificate file | `FAIL obligation:answer-no:Q1:all Certs.Q1_all.answer_no is declared in Certs.Q1_dedupe, not in its own module Certs.Q1_all` |
| `answers` | a certificate removed | `FAIL answers 7 of 8 answers checked; Q2 of the full machine is unchecked: neither answer_no nor answer_yes passed the audit` |

Not planted for this document, and so quoted from the source and its tests only:

- `kernel`: `Lean's kernel rejected module <module>: <the kernel's message>`
  (`src/gate/kernel.ts`). A full gate run stops such a file at `scan`;
  `tests/lean/gate/layers.test.ts` feeds it straight to the gate's later steps.
- `kernel-independent`: `rejected by: <kernels>`, and
  `lake check exited 0 without an "accepts" line from: <kernels>`
  (`src/gate/kernel-independent.ts`).
- `kernel-independent`, Doppio's answer, asked at the paranoid level on x86-64 Linux
  (`src/gate/doppio.ts`). Each line is followed by `; before it, ` and what the other
  kernels answered:
  - `Doppio rejected the export (exit 1)`
  - `Doppio declined the export (exit 2: it uses something Doppio does not support), which is no rejection and no yes`
  - `Doppio made no claim (exit 3: it ran out of room), which is no rejection and no yes`
  - `Doppio gave no verdict (exit 125): <its own reason>`
  - `Doppio exited <n> without the line "verdict <n>"`
  - `Doppio exited <n>, which is none of its answers`
  - `Doppio <how it stopped>`, for a time limit, a signal or a program that did not start
  - `Doppio was not started: <why>`, when the kit's file cannot be read, does not hash to
    the pinned SHA-256, or its copy cannot be written
- `frozen-after`: `<file> changed while the gate ran`, and
  `<path> appeared in the component folder while the gate ran` (`src/gate/inputs.ts`,
  `src/gate/component-inputs.ts`).
- The auditor's other lines: [audit/README.md](audit/README.md#check-ids).

### `check-spec.ts`

One `FAIL <id> <problem>` line per problem, under `manifest`, `spec` or `sentences`, with
the problems of the table above, then the count:

```
ok manifest factory.json: 2 goals, a bridge, 4 frozen paths
ok spec Spec.lean: 2 goals, 3 sub-goals, 3 assumptions, 1 bounds
FAIL sentences goals.md line 1: goal 1 is not word for word the "Goal 1:" line of Spec.lean (line 49); they first differ at character 16
CHECK-SPEC fail (1 problem)
```

### `read-back.ts status` and `freeze.ts`

A line that blocks names who acts next: the writer (the Lean and the component's files),
the main session (the read-back: the bundle, a fresh reader, `save` and every record) or the
person (the sentences, a choice, the approval):

```
BLOCKED goal 1 was read against an older Spec.lean; next: the main session runs the read-back again (bundle, a fresh reader, save, record)
READ-BACK blocked (2)
REFUSED save the answer file has blocks for goals 1, in that order, and factory.json lists goals 1 and 2; next: the main session saves the reader's whole answer as plain text, from its line "Goal 1" to its closing "Gaps:" line, and runs save again; a reader that left something out is replaced by a fresh reader on the bundle
REFUSED record the reading of goal 2 says "Empty: suspected", so it is not recorded as same; next: the main session records goal 2 as different and gives that line to the breaker as a lead; empty once a finding shows it
```

`freeze.ts` runs its checks in the order `manifest`, `sentences`, `layout`, `scan`, the
read-back status, the rows (Lean decides every row in a scratch tree: the one step of the freeze
that runs Lean), `files`, and prints `ok …`, `REFUSED <check> <fact>; next: …` or the
status or rows line for each. An answer, a choice or an approval without rows marked as an
agent's draft is refused unless `--draft-answers`:

```
REFUSED rows 14 answers and 2 choices are an agent's draft, not a person's; next: the person answers the rows themselves, or freezes a draft knowingly: make freeze COMPONENT=bell APPROVED_BY="<a name that says it is a draft>" DRAFT=1
```

It ends with one of:

```
FROZEN bell: 4 files hashed into frozen.sha256, approved by <name> (approval.json). A changed goal now goes back to the person.
NOT FROZEN bell (2 refusals)
REFUSED frozen bell is already frozen; next: the person thaws it first, which opens the goals again: node factory/bin/freeze.ts bell --thaw --approved-by <name>
THAWED bell by <name>: removed frozen.sha256 and approval.json. The goals are open again.
REFUSED thaw bell is not frozen, so there is nothing to thaw; next: the person approves the goals with freeze.ts bell --approved-by <name> once the read-back is clear
```

### `ask.ts` and `evidence.ts`

```
FAIL model tools/model.ts could not be loaded: Cannot find module '<x>/factory/src/evidence/model.ts' imported from ./tools/model.ts
FAIL Q1 all: more than 1 states can be reached and none of the first 1 is bad: no answer. Raise --max-states, or bound the model more tightly; Lean has to check every listed state
EVIDENCE not written: 8 of 8 answers refused
```

The second line is what `--max-states 1` gives on the sample. When the evidence fails the
tool's own check the line names the row: `the tool's own check refused its list: row <i> …`.

### `connect.ts`

```
FAIL contract Spec.World.calls: no contract test names this assumption: the wire delivers calls in any order and any number of times.
CONTRACTS fail (3 problems; 3 assumptions, 0 contract tests)
```

`connect.ts table --check` prints the `table` lines of the gate, as `FAIL table …`, and
`connect.ts observed --check` its `observed` lines, as `FAIL observed …`:

```
FAIL observed connect/alpha.sha256 is missing: nobody approved an abstraction
FAIL observed Observed.lean is not the text connect/observed.json generates (first difference at line 21): run connect.ts observed for this component
FAIL observed production's step threw on 1 of 4 rows (first: state 1 with call noise, RangeError): a partial step gives no total handler, a finding about production
```

The gate adds one of its own:

```
FAIL observed factory.json does not freeze connect/alpha.sha256: the person approves the abstraction at /freeze, with the goals
```

### `observe.ts`

```
FAIL observe the abstraction hides state that production's step reads: on the abstract state 1 {"rung":true} with the call press, record 0 with message 0 goes to {"rung":true} and answers silent and record 1 with message 0 goes to {"rung":true} and answers ring
OBSERVE refused (1 findings): no observed.json is written
FAIL observe the abstraction hides state along a real history: press, press, press (message index 0): production reached 1 and answered ring, the table says 1 and silent
FAIL observe the production folder changed after the recorded commit <commit>: observed.json is about older code; run the harness again
FAIL observed-rerun the harness with no commit recorded (no repository around the adapter, or no commit yet) writes other bytes than connect/observed.json (first difference at line 14): the file was not written by this harness from this production
OBSERVED-RERUN fail
```

Each was printed by a planted fault in `tests/observe/`.

### `report.ts`

One `not clean: <reason>` line per reason, then `REPORT not clean`:

```
not clean: the evidence gate is not green (not-given)
not clean: the proof gate is not green (stale)
not clean: 1 problem in the component's files
```

The states are `not-given`, `missing`, `unusable`, `stale`, `inconsistent` and `red`
(`src/report/gate-state.ts`).

### `check-claims.ts`

```
<file>:1:11: verified-system: never claim a "verified system"; say what was checked: "holds in the model", "checked by Lean"
<file>:2:7: guaranteed: "guaranteed" stands on its own here; a sentence may use it only when it also says "in the model"
CLAIMS fail (2 findings in 1 of 1 file)
```

Text inside double quotation marks or code formatting is exempt, so a document can state
the rule. The third rule id is `unclosed-code-fence`.

### The scan and the guard

Every finding of the scan is `<path>:<line>:<column> <rule> <message>`; the rule ids and
what each refuses are in [SCAN-HOOK.md](../../SCAN-HOOK.md#the-banned-constructs). Every
denial of the guard is `factory-guard <rule id>: <reason>`; the rule ids are in
[GUARD.md](../../GUARD.md#the-rules-as-built).

## The transient directory

`<transient>` is the value of `FACTORY_TRANSIENT_DIR` when that is an absolute path,
otherwise `/tmp/lean-factory` (`src/util/transient-dir.ts`). It holds `build/`, `verdicts/`,
`readback/`, `readings/` and `breaker/`. Nothing in it is trusted. No verdict of a row and no
reason for asking one is written there: the rows tool keeps its table in memory. See
[SETTINGS.md](../../SETTINGS.md#when-the-transient-directory-moves).

## Tests

From `workspace/`:

```sh
node factory/bin/run-tests.ts factory tests/gate
make test
make test-lean AREA=gate
```

`make test` runs every fast test; `make test-lean` runs the areas under `tests/lean`, which
need elan with `leanprover/lean4:v4.36.0`. A run in which no test ran, or every test was
skipped, is a failure.

Everything here was run on macOS arm64 with Node 24.15 and GNU Make 3.81. Linux was not
run.
