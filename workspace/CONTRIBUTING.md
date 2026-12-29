# Changing the kit

This file is for people who change the kit: the tooling under `factory/`, the agent
definitions, the commands and the skills. A Claude Code session started here reads
[CLAUDE.md](CLAUDE.md), which is short and does not include this file. Start Claude Code in
this folder, not in the repository root: the hooks, the commands and the skills are wired here.

The process is in [../FACTORY.md](../FACTORY.md), the user flow in
[../WORKFLOW.md](../WORKFLOW.md), what a green verdict rests on in [../TRUST.md](../TRUST.md),
and what the guard holds in [../GUARD.md](../GUARD.md).

## Layout

```
workspace/
├── CLAUDE.md                    what every session reads: under 30 lines
├── CONTRIBUTING.md              this file, for people who change the kit
├── makefile                     every goal; `make help` lists them
├── lean-toolchain               the Lean pin, one line
├── package.json, tsconfig.json  for the type check; the tooling has no runtime dependency
├── .claude/
│   ├── settings.local.json      the two hooks, the scratch directory, permissions
│   ├── agents/                  factory-writer, factory-reader, factory-breaker, factory-gate
│   ├── commands/                goals, spec, freeze, prove, understand, connect, report, gate
│   └── skills/                  factory-flow, factory-writing, factory-lean: loaded on demand
├── factory/                     the tooling: bin/, src/, tests/, lean/, audit/, templates/
└── components/<name>/           one folder per component, and nothing else in it
```

A component's files, who writes each one and which are frozen are listed in
[../WORKFLOW.md](../WORKFLOW.md), "A component's files". The file formats and every tool
are in [factory/README.md](factory/README.md).

Build trees, verdict files, the reader's bundle and the breaker's scratch folders live
outside the repository, under the transient directory: `/tmp/lean-factory`, or
`FACTORY_TRANSIENT_DIR` when it is set to an absolute path. Nothing there is trusted.

## The make goals

Run them in this folder.

| Goal | Variables | What it does |
| :-- | :-- | :-- |
| `make init` | | installs the two development dependencies |
| `make typecheck` | | type-checks the tooling and every component's TypeScript |
| `make test` | | the fast tests of the tooling, everything outside `tests/lean` |
| `make test-lean` | `AREA=<area>`, `JOBS=<n>`, `SHARD=<i>/<n>` | the tests that run Lean; four areas side by side unless `JOBS` says otherwise, the slowest (`gate`, `cheats`, `audit`, `rows`) started first. `SHARD`, with `AREA`, runs one part of that area's files; it is for CI, which runs the cheat suite in six parts |
| `make claims` | | checks documents, commands, agents, skills and reports for the two phrases the factory never uses |
| `make new` | `COMPONENT` | creates `components/<name>/` with an empty `goals.md` and `world.md` |
| `make check-spec` | `COMPONENT` | `factory.json`, the comment grammar of `Spec.lean`, and the sentences word for word. Runs no Lean |
| `make lakefile` | `COMPONENT` | writes the one generated `lakefile.toml` |
| `make build` | `COMPONENT` | compiles the component in a scratch tree and prints the first error. Never a verdict |
| `make read-back` | `COMPONENT` | writes the reader's bundle: `Spec.lean` without its comments |
| `make freeze` | `COMPONENT`, `APPROVED_BY`, `DRAFT=1` | has Lean decide the behaviour rows, records the approval and freezes the goal files; `DRAFT=1` accepts an agent's draft answers. The person's step |
| `make evidence` | `COMPONENT` | asks every question of the model and writes the certificates. Claims, not a verdict |
| `make factory-proof-gate` | `COMPONENT`, `PARANOID=1` | the proof gate. Prints `VERDICT green` or `VERDICT red` |
| `make factory-evidence-gate` | `COMPONENT`, `PARANOID=1` | the evidence gate. Prints `VERDICT green` or `VERDICT red` |
| `make factory-connect-gate` | `COMPONENT`, `PARANOID=1` | the connect gate: the goals of production's observed step. Prints `VERDICT green` or `VERDICT red`. Runs no production code |
| `make observed-rerun` | `COMPONENT` | runs the production harness again and requires the bytes of `connect/observed.json`. Runs production code |
| `make factory-component-gates` | | the gates at the paranoid level for every frozen component, with the observed re-run where there is an observed step: the final gate without the tests. Prints `COMPONENT GATES green` or `COMPONENT GATES red`. The one goal for every component that the gate agent may run. Runs production code |
| `make factory-final-gate` | | type check, both test goals, and the gates at the paranoid level for every frozen component, with the observed re-run where there is an observed step; all but the Lean-running tests run one after another beside them. Prints `FINAL GATE green` or `FINAL GATE red`. CI and the person run it, never an agent |
| `make report` | `COMPONENT`, `PARANOID=1` | runs the gates afresh, and the observed re-run where there is an observed step, and writes `REPORT.md` from what they printed |
| `make kit-freeze` | | records the kit's own Lean files in `kit.sha256`, after a deliberate change |

A gate goal prints `VERDICT green` or `VERDICT red`; read that line, not the exit code.
`gate.ts` itself exits 0 for green, 1 for red and 2 when it could not run, but `make`
turns every failed recipe, red included, into exit 2. The goal writes its verdict file
under `<transient>/verdicts/`.

The slow goals take minutes. On the arm64 Mac they were written on, `make test-lean` took
about eight. `make factory-final-gate` took 8 minutes 16 seconds when an agent ran it, and
9 minutes 44 seconds and 10 minutes 13 seconds when the main session ran it with only light
work beside it. An agent's Bash command stops at ten minutes, so no agent runs the final gate:
CI runs it on every change, and the person runs it in a terminal. An agent runs
`make factory-component-gates` instead, which on the sample takes well under a minute. Run the
slow goals in the background and go on working.

## Changing the tooling

The tooling is TypeScript that Node 24 runs as it is, with no build step.

- ES modules, with the `.ts` ending written out in every import. Only syntax that can be
  erased: no `enum`, no parameter properties, no namespaces.
- No runtime dependency. Tests use `node:test`, one `*.test.ts` file per subject under
  `factory/tests/<area>/`. A test that starts Lean goes under `tests/lean/<area>/`.
  `make test-lean` runs the files of `tests/lean/cheats` in one process (`run-tests.ts
  --one-process`), so that they share one queue of gate runs: a cheat file must leave
  process-wide state (the environment, the working folder) as it found it. It must not rely
  on another file of the suite either, because CI runs the files in different jobs.
  `make test-lean` runs two files of `tests/lean/gate` side by side (`--files-at-once 2`): a
  file there keeps to folders of its own.
- A tool is one file in `bin/` that calls code in `src/`. It runs its main part under
  `if (import.meta.main)`, sets `process.exitCode` and never calls `process.exit()`.
- Same input, same output, byte for byte: no clock time, no duration, no absolute path and
  no random value in anything a tool prints or writes.
- Write the test first, see it fail, then make the change. A gate check that is added or
  loosened needs a test with a cheat that it stops.
- After a deliberate change to a Lean file of the kit (`lean/`, `audit/`), run
  `make kit-freeze` and read the diff of `kit.sha256`. Until then every gate is red at
  `kit`, and the rows tool and the probe refuse to build. `lean/Factory/Statements.lean` is the
  part a reader has to believe: `tests/lean/certlib/sources.test.ts` holds it to its ten names.
- A new version of Doppio is a new file in `factory/vendor/doppio/` and a new hash in
  `factory/src/gate/pins.ts` in the same change, after its theorem was read at that commit.
- The behaviour rows are `src/rows/` and `bin/rows.ts`; the probe `bin/probe.ts`. Their fast
  tests are `tests/rows/` (the record, the picks, the clearing rule, blindness, every line), the
  ones that run Lean `tests/lean/rows/`, and the cheats of the class `rows` in
  `tests/lean/cheats/rows.test.ts`. Keep them blind: nothing a tool writes or prints before the
  last answer may show a verdict or why a row was asked.
- A refusal or a blocking line of a tool ends by naming who acts next:
  `; next: the writer …`, `; next: the main session …` or `; next: the person …`, built by
  `withNext` in `factory/src/readback/direction.ts`. The agents and the commands act on
  that part, so a new refusal ends the same way, and `tests/readback` and `tests/rows` hold
  every refusal of `read-back.ts`, `freeze.ts` and `rows.ts` to it.
- `tests/lean/sample` compares the sample's `REPORT.md` byte for byte: run
  `make report COMPONENT=bell` after a change to the kit's Lean files or to the report.

Before handing work back, run `make typecheck`, `make test` and `make test-lean`, and for
a change that touches a gate also `make factory-component-gates`. Together they are what the
final gate runs. A person may run `make factory-final-gate` in a terminal instead; an agent
never runs it.

## The agents, the commands and the skills

The tools' own lines are the guidance; the markdown is reference. Correctness never rests on an
agent following its text: an agent that ignored every word would get a red verdict, never a
false green. So:

- **An agent definition** says the role, the tools, what the prompt gives, what to run and the
  exact answer, and tells the agent to act on the `next:` part of the tools' lines. Its `name`
  and its `tools:` line are what the guard binds a role to (`factory/src/guard/`).
- **A command** is a short list of steps: run a tool, relay its lines word for word, take the
  next step from the tool's `next:` text, and put every decision of the person to the person.
- **A skill** under `.claude/skills/<name>/SKILL.md` holds know-how that is loaded on demand:
  `factory-writing` and `factory-lean` are preloaded into the writer through the `skills` field
  of its definition (`factory-lean` into the breaker too), and `factory-flow` is the main
  session's reference.
- **No text claims to enforce a rule** that the guard or the gate does not hold. Write "the
  guard refuses" only where a test in `tests/guard` or `tests/docs/guard-rehearsal.test.ts`
  shows it.

`tests/docs` holds the four agents, the eight commands and the skills to the kit as built: every make goal
and variable is one the `makefile` has and accepts (`make -n`); every tool line passes the
tool's own argument reader; every file name is one the kit knows; every quoted tool line is
still printed by the tool (`QUOTED_OUTPUT` in `tests/docs/kit-facts.ts`); `/gate` lists the
gate's checks and the auditor's lines in the gate's order; `/spec` offers exactly the values
`read-back.ts` takes; every step of `FACTORY.md` belongs to one command; every Lean and JSON
block of `factory-writing` is a run of lines of a template; and `guard-rehearsal.test.ts` puts
every command line to the guard in the role that would run it. Change the text when you change
the output, and the list when a document stops quoting a line.

## The sample

`components/bell` is a complete component, frozen as a draft that no person approved, its
rows answered by an agent and marked as its draft. It is also the fixture of three test areas
(`tests/lean/sample`, `tests/lean/cheats`, `tests/lean/rows`). `components/turnstile` holds goals and world lines
only. [../GETTING-STARTED.md](../GETTING-STARTED.md) says how to start a component of your
own and what removing the sample takes with it.
