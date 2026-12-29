# Getting started

This guide installs the tools, runs the sample component through both gates, reads its
report, and then starts a component of your own in Claude Code.

Steps 1 and 2 were run as written, on macOS arm64. Step 3 was not: no command was ever run
as a slash command and no agent definition as an agent. Each step says what was seen.

## Prerequisites

On the host you need:

- **elan**, with the Lean toolchain `leanprover/lean4:v4.36.0` installed.
  `workspace/lean-toolchain` pins that version. The gate starts Lean through elan and
  installs nothing: without the toolchain its first check, `toolchain`, fails. It looks for
  elan in the folder `ELAN_HOME` names, or in `~/.elan`, and does not need elan on the
  `PATH`.
- **Node 24**. It runs the kit's `.ts` files directly; there is no build step.
- **make**. GNU Make 3.81, the make of macOS, is enough.
- **Claude Code**, for step 3.

To see what is there:

```sh
elan toolchain list
node --version
make --version
```

On the machine this was written on they printed `leanprover/lean4:v4.36.0`, `v24.15.0` and
`GNU Make 3.81`. In `workspace/`, where elan reads the pin:

```sh
lean --version
lake --version
```

```
Lean (version 4.36.0, arm64-apple-darwin24.6.0, commit 611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9, Release)
Lake version 5.0.0-src+611c117 (Lean version 4.36.0)
```

The gate compares exactly these: the version, the commit and the whole Lake line. The
platform in the middle is not compared.

**Or use the container.** With Docker and make on the host and nothing else, the root
`makefile` builds an image that holds all of the above. The image was never built and no
container goal was ever run, so treat the first run as the test. See
[CONTAINER.md](CONTAINER.md).

## Step 1: Install the dependencies and test the tooling

Every command from here on runs in `workspace/`.

```sh
make init
```

It runs `npm install`, which installs the TypeScript compiler and Node's type definitions:
four packages. They serve the type check only. The tools, the tests and the gates import
nothing but Node's own modules, and ran here in a copy of the workspace that had no
`node_modules`. On a first run npm also wrote `package-lock.json` again with other
indentation and the same content.

```sh
make typecheck
make test
```

`make typecheck` ends in `TYPECHECK pass`. `make test` runs the fast tests of the tooling
and ends in a line of counts and `TESTS PASS`; it took about a minute and a half. The
tests that run Lean are a separate goal, `make test-lean`, and take minutes. One area of
them took 30 seconds:

```sh
make test-lean AREA=sample
```

```
TEST-LEAN pass: 1 area (sample)
```

The final gate, `make factory-final-gate`, runs the type check, both test goals and the gates
of every frozen component at the paranoid level. On the arm64 Mac it took 8 minutes 16 seconds
when an agent ran it, and 9 minutes 44 seconds and 10 minutes 13 seconds when the main session
ran it. One Bash command of an agent stops at ten minutes, so no agent runs it: CI does, and
you do, in a terminal of your own.
`make factory-component-gates` runs the same gates without the tests; that is the goal a gate
agent runs for every component at once.

`make help` lists every goal. [workspace/CONTRIBUTING.md](workspace/CONTRIBUTING.md) has
the list with the variables each one takes.

## Step 2: Run the sample through the gates

`components/bell` is a complete component: a bell that must ring exactly once however
often the press arrives. It has two goals, three assumptions, 14 rows of behaviour that
were answered before the freeze, two wrong versions and a small model.

```sh
make factory-proof-gate COMPONENT=bell
```

The gate prints one line per check, 69 of them for this component, and then the verdict.
It took about 10 seconds. Some of its lines:

```
ok frozen 5 frozen files match frozen.sha256
ok approval approved by sample draft, no person approved it: 2 goals, 5 frozen files, 14 behaviour rows answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's)
ok sentences 2 goals and 3 assumptions agree with Spec.lean
ok kernel-independent skipped (standard level)
ok goals 2 of 2 goals proven
ok wrong-versions 2 wrong versions proven wrong; every goal is broken by at least one
ok rows 14 of 14 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 4 forbidden by it, rows 9 and 5 on either side of its line; …
VERDICT green
verdict file: /tmp/lean-factory/verdicts/bell.proof.json
```

- **The verdict is the line `VERDICT green` or `VERDICT red`.** Nothing else is: not the
  exit code of make, and not the verdict file, which lies in a directory agents can write
  to.
- **The sample is frozen as a draft.** The `approval` line prints the name on record,
  `sample draft, no person approved it`. No person approved these goals. The read-back of
  the goals was written by the same agent that wrote the Lean, not by a reader that had
  seen nothing, and the 14 rows were answered by an agent, each answer marked as its draft.
- **The rows are decided again on every run.** Each row a person answered before the freeze
  is a theorem the gate proves again from the frozen goals: forbidden by a goal, or allowed up
  to 4 calls. A goal changed after the freeze fails here, whatever the records say.
- **Proven means the Lean version.** The sample has no production code and no contract
  test.

```sh
make factory-evidence-gate COMPONENT=bell
```

This gate also compiles the model and its eight certificates, and took about 12 seconds.
Its last lines:

```
ok answers 8 of 8 answers checked by Lean: 6 no, 2 yes
VERDICT green
verdict file: /tmp/lean-factory/verdicts/bell.evidence.json
```

```sh
make report COMPONENT=bell
```

It runs the three gates again, afresh, and the observed re-run of the sample's stand-in for
production (which runs that code), and writes `components/bell/REPORT.md` from those verdicts,
the re-run's lines and the component's files. Its last lines are `wrote bell/REPORT.md` and
`REPORT clean`. Run on a copy of the workspace, it wrote the file that is shipped, byte
for byte. Read the report: each goal with its status, the wrong versions, the trust list
with `Contract test: none` under every assumption, the answers with the bounds of the
model, and what was not checked.

One line of the report is there on purpose. Under "What holds up each answer" the
assumption `genuine` reads `Holds up nothing: a finding for the person.` Removing it from
the model changes no answer. The sample keeps it so that the report shows what such a
finding looks like. It is not a failure, and the gate stays green.

**The paranoid level** adds independent kernels:

```sh
make factory-proof-gate COMPONENT=bell PARANOID=1
```

The line `kernel-independent` then names the kernels that accepted the component: Lean's
own twice, and `con-leche`, `con-ron`, `lean4lean` and `nanoda`. On macOS it ends with
`run with --inadvisably-no-sandbox: Lake's sandbox needs Linux bubblewrap, so on this machine the checkers ran without one; Doppio did not run: it needs x86-64 Linux, so this verdict says nothing about it`.
On Linux the kernels run inside bubblewrap. That has run in CI only, on GitHub's Ubuntu runner
([CONTAINER.md](CONTAINER.md#ci)). On x86-64 Linux the gate also
runs Doppio, and after a yes the line names it:
`Doppio accepted the same export file (exit 0)`, followed by what that yes rests on
([GATE.md](GATE.md#the-kernel-re-check-and-the-independent-kernels)). No native run of Doppio
has been made yet.

**A red verdict** looks like this. The other component, `turnstile`, holds only its two
sentence files:

```sh
make factory-proof-gate COMPONENT=turnstile
```

```
FAIL layout lakefile.toml is missing
FAIL manifest factory.json is missing
FAIL frozen not run: manifest failed
FAIL approval 2 problems; first: approval.json is missing: nobody approved these goals
FAIL sentences Spec.lean is missing
```

and further down `VERDICT red`, the `verdict file:` line, and make's own
`make: *** [factory-proof-gate] Error 1`. That is the right answer for a component nobody
has specified yet. The first `FAIL` line is the one to read.

## Step 3: Start Claude Code and build a component

Start Claude Code with `workspace/` as its working directory. The commands, the agents, the
skills and the two hooks load from `workspace/.claude/` at the start of a session, and the
session reads `workspace/CLAUDE.md`, a page of under 30 lines: only the gate decides, and
every tool line that blocks or refuses ends by naming who acts next, `the writer`,
`the main session` or `the person`. The commands follow those lines. The reader agent is
defined to start without any `CLAUDE.md` (`omitClaudeMd`, which needs Claude Code 2.1.271 or
later), and the writer preloads its two skills through the `skills` field.

**None of this step was run.** The eight command files were never run as slash commands,
the four agent definitions never as agents, no skill was seen loaded, and neither hook was
seen at work in a live session. What was run is the tools behind them, by hand, on the
sample and on copies of it. Expect the first real run to find what that could not.

**Check that the hooks are there.** Claude Code treats `settings.local.json` as a personal
file, and a machine may ignore it in git. The repository's `.gitignore` takes this one
file back. From the repository root:

```sh
git check-ignore -v workspace/.claude/settings.local.json
```

It names the rule that decides, or prints nothing. A rule that starts with `!` keeps the
file, and so does no rule at all; any other rule ignores it. On the machine this was
written on it printed the `!` line of the repository's `.gitignore`. A clone without that
file has no guard and no scan hook, and nothing warns about it. The gates work all the
same. [SETTINGS.md](SETTINGS.md#sharing-the-setup) has the details.

**On the component that is not started.** `components/turnstile` holds two goals and five
promises of the outside world. An agent drafted them; no person wrote or agreed to a line.
They are a starting point:

```
/goals turnstile
/spec turnstile
/freeze turnstile
/prove turnstile
/understand turnstile
/connect turnstile
/report turnstile
```

- `/goals` puts each drafted line to you as a question and writes the two files in your
  words. Skip it only if the sentences already say what you mean.
- `/spec` has a writer agent translate the goals into Lean, a fresh reader agent turn the
  Lean back into English, and a breaker agent try to break the goals. It runs
  `read-back.ts status` after each step and does what its first `BLOCKED` line says. Where
  a reading differs from your sentence, you pick which of the two stands. Then it asks you
  rows of behaviour, such as `not pressed; noise -> ring`, one at a time and blind: should
  this happen? Lean decides each row from the goals and a tool compares; where you and Lean
  disagree, you pick which stands. A goal is cleared only through rows.
- `/freeze` shows you each goal beside its reading and the rows, and asks for your approval.
  The guard is meant to ask you to confirm the freeze itself.
- `/prove` runs writer agents, the probe and the proof gate until the gate prints
  `VERDICT green`, or hands a goal back to you as false as written or unproven.
- `/understand`, `/connect` and `/report` build the model and its evidence, tie the Lean
  core to production code, and write `REPORT.md`.
- `/gate turnstile` explains a red verdict at any point: the first failing check, and who
  acts next.

[WORKFLOW.md](WORKFLOW.md) describes each command: what it asks you, what it writes, and
where you decide.

**On a component of your own.** Pick a name of lowercase letters, digits and single
dashes:

```
/goals <name>
```

When the folder is missing, the command creates it with `make new COMPONENT=<name>`. For
the name `doorbell` that goal printed two lines starting with `ok created doorbell/goals.md`
and `ok created doorbell/world.md`, and a third starting with `NEW doorbell:`. Both files
are empty, and nothing else is created: every other file is written by a writer agent or a
tool at its own step.

## Step 4: Replace the sample

`bell` is a shape to replace, and the kit's own tests use it:

- `factory/tests/lean/sample/` holds the sample to what is said about it.
- `factory/tests/lean/cheats/` applies each cheat of its regression suite to a
  copy of the sample.
- `factory/tests/lean/rows/` asks, decides and freezes rows of behaviour, and
  probes, on copies of the sample.
- One fast test in `factory/tests/build/makefile.test.ts` runs a gate goal on it.
  With the folder removed, `make test` failed on that one test and passed the others.

So either keep `components/bell` beside your own components as the fixture of those
tests, or remove it together with the three test areas and that one test. The second choice
also removes the cheat suite, the tests that show what each layer of the gate catches
([TRUST.md](TRUST.md)). Then:

- Remove `components/turnstile` if you do not build it.
- The documents and `/report` name `bell` in their examples. Change them when it is gone.
- `make factory-final-gate` and `make factory-component-gates` need at least one frozen
  component. With none, the closing line of each names the part `no-frozen-component` and is
  red.
- Review [workspace/CLAUDE.md](workspace/CLAUDE.md) once your components are there: every
  Claude Code session in the workspace reads it. [workspace/CONTRIBUTING.md](workspace/CONTRIBUTING.md)
  is for whoever changes the kit.
