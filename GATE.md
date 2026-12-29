# The gate

The gate is the one program of the kit whose answer counts. It reads a component folder,
compiles the Lean files itself in an empty tree, has a stand-alone auditor and Lean's kernel
look at what was compiled, and prints one line per check and then `VERDICT green` or
`VERDICT red`. It makes no judgement call and repairs nothing. The same files give the same
lines and the same verdict file.

All paths below are relative to `workspace/`, the directory you start Claude Code in. The
file formats, every tool with its usage line and exit codes, and the fault lists are in
[workspace/factory/README.md](workspace/factory/README.md). The process the
gate serves is [FACTORY.md](FACTORY.md), steps 9, 11 and 13.

## How the pieces fit

A component is one folder, `components/<name>/`. A person approves its goals once and
`freeze.ts` records their hashes. Writer agents then write the implementation, the proofs,
the wrong versions and the model. Nothing an agent says about that work counts. A make goal
starts `factory/bin/gate.ts`, and the verdict is the line that program prints.

The pieces:

- `factory/bin/gate.ts`: the command line.
- `factory/src/gate/`: `run-gate.ts` holds the order of the checks; `text-checks.ts`
  the checks that read text; `build.ts`, `hermetic.ts` and `tree.ts` the build; `audit.ts`,
  `audit-request.ts` and `audit-lines.ts` the audit; `kernel.ts` and `kernel-independent.ts`
  the kernel re-checks; `outcome.ts` what is concluded; `verdict.ts` what is printed;
  `pins.ts` everything that is pinned.
- `factory/audit/`: the auditor, a Lean program of its own
  ([its README](workspace/factory/audit/README.md)).
- `factory/lean/`: the certificate library `Factory`
  ([its README](workspace/factory/lean/README.md)).
- `factory/kit.sha256`: the record of the kit's own Lean files.
- `makefile`: the goals `factory-proof-gate`, `factory-evidence-gate`, `factory-connect-gate`,
  `observed-rerun`, `factory-component-gates`, `factory-final-gate` and `kit-freeze`.
- `factory/src/rows/`: the behaviour rows. `gate.ts` holds the gate's part (which frozen
  rows it decides again, the `Rows.lean` it renders into its own tree, the build that leaves out
  a row that no longer compiles), `lean.ts` the renderer, `record.ts` the strict reader of the
  rows in `approval.json`, `coverage.ts` the clearing rule; the rest is the rows tool's and the
  probe's, and no part of the gate.
- `factory/src/connect/observed-format.ts`, `observed-lean.ts` and `observed-check.ts`:
  the reader of `connect/observed.json`, the generator of `Observed.lean` and the `observed`
  check of the connect gate. The harness that writes the file, `factory/bin/observe.ts`
  with `factory/src/observe/`, is no part of the gate: the gate never runs it.
- `.claude/commands/gate.md`: `/gate <component>`, which explains a red verdict.
- `factory/tests/gate/` (fast) and `factory/tests/lean/gate/` (runs Lean); for
  the connect gate also `factory/tests/connect/`, `factory/tests/observe/` and
  `factory/tests/lean/observed/`.

## What a green verdict claims

For the files whose hashes make up the verdict's `inputs` value:

- the frozen files are the ones `frozen.sha256` records, and `approval.json` records the
  same files and the behaviour rows the goals were cleared through;
- proof gate: every frozen row Lean decided at the freeze is decided by Lean again, on this
  run, from the frozen goals, as the person answered it ("allowed" up to the bound only), and
  the rows that hold still clear every goal not approved without rows;
- `Table.lean`, when there is one, is the text generated from `connect/table.json`;
- for the connect gate: `Observed.lean` is the text generated from `connect/observed.json`,
  production's step is total on that table, and the abstraction the harness ran is the one
  `connect/alpha.sha256` approves, which `factory.json` freezes;
- the folder holds nothing a component may not hold;
- the gate compiled those files itself, in an empty tree, with the pinned Lean;
- in the compiled modules each theorem the manifest names exists with exactly the approved
  statement, rests on `propext`, `Classical.choice` and `Quot.sound` only, and is accepted
  by Lean's kernel a second time.

Under these assumptions:

- the toolchain under `ELAN_HOME` is the real Lean 4.36.0;
- the kit's Lean files are the ones `kit.sha256` records, and that record and the gate's
  own TypeScript were not tampered with;
- Lean's kernel is sound. The paranoid level asks four other kernels, and Doppio on x86-64 Linux.

What that leaves you to trust, by name:

| Part | Where | Why it is trusted |
| :-- | :-- | :-- |
| Lean's kernel | the toolchain | it checks every proof; nothing in the kit checks it |
| The approved goals and every `Assumption:` line | `Spec.lean`, `goals.md`, `world.md` | a person approves them; Lean checks proofs, not whether a goal says enough |
| Ten definitions: `Machine`, `Machine.run`, `Machine.Never`, `Machine.Sometimes`, `FalseAsWritten`; for the rows `answers`, `Decides`, `Forbids`, `AllowedUpTo`, `both` | `factory/lean/Factory/Statements.lean` | every answer, every row and every tie of a check to its goal is stated with them; the file imports nothing |
| Which frozen rows are held to which statement, and the clearing rule | `factory/src/rows/gate.ts`, `lean.ts` (the names of `Rows.calls_<k>`, `Rows.answers_<k>`, `Rows.bound` are compared, their values are rendered from `approval.json`), `record.ts`, `coverage.ts`; `rowsObligations` in `src/gate/audit-request.ts`; the `rows` check in `src/gate/outcome.ts` | a row's statement is built from the person's frozen answer and the frozen goal; a fault here could hold a row to the wrong statement |
| The auditor's loader call, term walk, statement comparison and two allow-lists | `factory/audit/Auditor/` | its README lists each part |
| The gate's TypeScript and Node | `factory/src/`, `factory/bin/gate.ts` | a program cannot vouch for its own bytes; that is for version control and review |

## Running it

```sh
make factory-proof-gate COMPONENT=bell
make factory-evidence-gate COMPONENT=bell PARANOID=1
make factory-connect-gate COMPONENT=bell
```

or the tool directly:

```sh
node factory/bin/gate.ts proof bell
node factory/bin/gate.ts evidence bell --paranoid --json /tmp/lean-factory/verdicts/bell.evidence.json
node factory/bin/gate.ts connect bell
```

Usage: `gate.ts <proof|evidence|connect> <component> [--paranoid] [--json <file>] [--components-dir <dir>] [--keep]`

| Option | Effect |
| :-- | :-- |
| `--paranoid` | adds the independent kernels; the verdict's `level` is `paranoid` |
| `--json <file>` | writes the verdict file; the folder is created |
| `--components-dir <dir>` | reads the component from `<dir>/<component>` in place of `components/<component>` |
| `--keep` | keeps the temporary tree and prints `gate: the temporary tree is kept at <path>` on stderr; it changes no line of the output |

The make goals:

- `factory-proof-gate`, `factory-evidence-gate` and `factory-connect-gate` take
  `COMPONENT=<name>` and optionally `PARANOID=1`. They write the verdict to `<transient>/verdicts/<component>.<gate>.json`,
  after removing the file of an earlier run, and print `verdict file: <path>` after the
  `VERDICT` line. `<transient>` is `/tmp/lean-factory` unless `FACTORY_TRANSIENT_DIR` names
  another absolute path ([SETTINGS.md](SETTINGS.md)).
- `observed-rerun` takes `COMPONENT=<name>` and runs `observe.ts <name> --check`: the
  production harness again, compared byte for byte with `connect/observed.json`. It runs the
  component's production code; it is no gate and prints no `VERDICT` line, but
  `OBSERVED-RERUN pass` or `OBSERVED-RERUN fail`. See
  [the connect gate](#the-connect-gate-and-the-observed-re-run).
- `factory-component-gates` takes nothing. For every folder under `components/` that holds a
  `frozen.sha256` it runs the proof gate with `PARANOID=1`; when the folder holds a
  `model.json`, the evidence gate with `PARANOID=1`; and when it holds a
  `connect/observed.json`, the connect gate with `PARANOID=1` and the observed re-run. Each
  comes under a heading such as `=== proof gate: <name> ===` or
  `=== observed re-run: <name> ===`. Every part runs whatever failed before it. The last line is
  `COMPONENT GATES green: …` or `COMPONENT GATES red: <parts>`, and it names the components
  that are not frozen and so were not gated. The parts are `proof-gate:<name>`,
  `evidence-gate:<name>`, `connect-gate:<name>`, `observed-rerun:<name>` and
  `no-frozen-component`. It is the final gate without the tests, and the one goal for every
  component that the gate agent may run.
- `factory-final-gate` runs `typecheck`, `test` and `test-lean`, and beside the Lean-running
  tests the same gates and re-runs as `factory-component-gates`, under the same headings with
  ` (run beside test-lean)` added. Every part runs whatever failed before it. The last line is
  `FINAL GATE green: …` or `FINAL GATE red: <parts>`, with the parts above and `typecheck`,
  `test` and `test-lean`. It takes about ten minutes, close to or past the ten minutes one Bash
  command of an agent may run, so CI and the person run it and no agent does. Its measured runs
  are under
  [the connect gate](#the-connect-gate-and-the-observed-re-run).

### Exit codes

| Code | `gate.ts` | A make gate goal |
| :-- | :-- | :-- |
| 0 | `VERDICT green` | green |
| 1 | `VERDICT red` | not returned: make turns a failed recipe into 2 |
| 2 | no verdict: a usage error, a name that is not a component name, no such component folder (or it is a symlink), the temporary tree could not be made, or the `--json` file could not be written | red, or the gate could not run, or a missing or wrong `COMPONENT` or `PARANOID` |

So after `make`, read the `VERDICT` line and not the exit code. When there is no `VERDICT`
line the gate has not judged anything.

On the arm64 Mac this document was written on, the proof gate on the sample `bell` took
about 10 seconds at the standard level and about 16 at the paranoid level (its `Check` and
`Rows` modules are compiled, audited and replayed with the rest), the evidence gate about 12
at the standard level, and the connect gate about 7 at the standard level.

`bell` is the sample component. **It is frozen as a draft**: its `approval.json` names
`sample draft, no person approved it`, the gate prints that name in its `approval` line,
its readings were written by the agent that wrote the Lean, and its 14 behaviour rows were
answered by an agent, every answer and choice marked as an agent's draft, and frozen with
`DRAFT=1`. No person approved it.
`turnstile`, the other folder under `components/`, holds a draft `goals.md` and `world.md`
and nothing else. It is not frozen, so the component gates and the final gate name it as not
gated.

## The three gates and the two levels

| | Proof gate (step 9) | Evidence gate (step 11) | Connect gate (step 13) |
| :-- | :-- | :-- | :-- |
| Compiles | `Spec`, `Check`, `Bridge`, `Impl`, `Proofs`, `Verdict`, `Wrong`, and `Table` when present; with frozen rows, the `Rows` it renders | the same, and `Model` and every `Certs.*` module | `Spec`, `Bridge`, `Observed`, `ObservedProofs`, and nothing of `Impl` |
| Takes its theorems' names from | `factory.json`, `wrong.json` | `model.json` | `factory.json`'s goals, and the kit's fixed names `ObservedProofs.goal<n>` and `ObservedProofs.goal<n>_broken` |
| Theorems it asks for | `top`; per goal `goal:<n>` and, optional, `goal-false:<n>` and `goal-refuted:<n>`; `bridge` when the manifest has one; `wrong:<name>` per wrong version; with rows, `decides:<n>` per goal cleared through rows and `row:<k>` per frozen row | per question, for the full machine and for each switch: `answer-no:<Q>:<switch or all>` and `answer-yes:<Q>:<switch or all>`, both optional | per goal `observed:goal:<n>`, of `<goal statement> Observed.handler`, and, optional, `observed:goal-broken:<n>`, of its negation; both in module `ObservedProofs` |
| Summary checks | `goals`, `wrong-versions`, `rows` | `answers` | `observed-goals` |
| Green means | every goal is proven, every wrong version is proven wrong, and every frozen row is decided again by Lean as it was answered | every answer is checked by Lean as `no` or as `yes` | every goal holds for production's step as the harness observed it, checked by Lean |

Every gate scans every Lean file of the folder, also the ones it does not compile. The proof and
the evidence gate compile none of the connect gate's modules and mean what they meant before it
existed; a production bug turns only the connect gate red.

| Level | How | What it adds |
| :-- | :-- | :-- |
| standard | the default | nothing: `kernel-independent` reads `ok kernel-independent skipped (standard level)` |
| paranoid | `--paranoid`, or `PARANOID=1` | an export of the component's constants is checked by six kernels, four of them not Lean's own, and by Doppio as well on x86-64 Linux |

## The checks, in order

Fourteen checks are common to the three gates; the connect gate adds `observed` after `table`.
The summary checks come last: `goals`, `wrong-versions` and `rows` for the proof gate. Every check prints
`ok <id> <detail>` or `FAIL <id> <detail>`. A detail is one line of at most 2,000 characters
with no absolute path and no time in it. A detail often quotes a component's own text, such as
a string literal in a Lean error, so a character that hides or reorders text (a bidirectional
override, a zero-width space, a byte-order mark, a soft hyphen) and a C1 control character is
written as `\u{hex}`: the line shows what is there, in the order it is there.

| Id | What it reads | What makes it fail | The cheat or mistake it is there for |
| :-- | :-- | :-- | :-- |
| `toolchain` | `lean-toolchain`; the answers of `lean --version`, `lake --version` and `lean --print-prefix`, each started through `elan run leanprover/lean4:v4.36.0` | the file is not exactly `leanprover/lean4:v4.36.0` and a newline; the toolchain is not installed (the gate installs nothing); the version, the commit `611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9` or the Lake version line differs | another Lean chosen by a nearby `lean-toolchain` file or by a variable; a changed pin |
| `kit` | `factory/kit.sha256` and every `*.lean` and `lakefile.toml` under `lean/`, `audit/` and `src/gate/lean/` of the kit | the record does not parse; a file changed; a listed file is gone; a source file is not listed | a weakened certificate library, auditor or exporter |
| `layout` | the names and kinds of everything in the component folder; `lakefile.toml` | a symlink, an unknown file or folder, `lakefile.lean`, a `lean-toolchain`, a `.lean` file outside the allowed set, two paths that differ only by letter case, a file that cannot be read; `lakefile.toml` missing or not the generated text; for the evidence gate, a certificate file `model.json` does not call for | a lakefile that runs code or switches the kernel off; a module nobody listed; a certificate compiled with no statement to hold it to |
| `manifest` | `factory.json`, `wrong.json`; for the evidence gate `model.json` | not strict JSON (a key written twice is refused), an unknown or missing key, a value of the wrong form; the evidence gate with no `model.json` | a file that shows a person one value and hands the gate another |
| `frozen` | `frozen.sha256` and each file it lists | the record is missing or malformed; it does not list exactly what `factory.json` freezes; a hash differs | a goal edited after approval |
| `approval` | `approval.json`, `frozen.sha256` | the file is missing; it is not byte for byte what `freeze.ts` writes; its files and hashes are not those of `frozen.sha256`; a reading in it was not made against the frozen `Spec.lean`; a goal in it was neither read as `same` nor kept by the person with a rewritten sentence; a finding in it is open; it holds no behaviour rows (a freeze from before rows); its rows, taken at their word, break the clearing rule: a row unanswered or never compared with Lean, a disagreement with Lean without the person's choice about that verdict, a goal with no row it forbids or no allowed row one call or one answer away | a `frozen.sha256` written by hand around the read-back and the approval; goals approved on a reading alone |
| `sentences` | `goals.md`, `world.md`, `Spec.lean`, `factory.json`, as text | a file off its grammar; goal N not word for word the `Goal N:` line; the promises of `world.md` not exactly the `Assumption:` lines; a goal of `factory.json` that names another declaration than the one under its `Goal N:` line; a bridge without sub-goals or the reverse | the person's sentence standing above a different statement; an assumption the person never wrote |
| `scan` | every `.lean` file of the folder | a banned construct for the file's class; a file that is not valid UTF-8 | `sorry`, an axiom, `native_decide`, the kernel switched off, new syntax, code that runs while a file compiles ([SCAN-HOOK.md](SCAN-HOOK.md)) |
| `table` | `connect/table.json`, `Table.lean` | one of the two without the other; an invalid table; `Table.lean` not byte for byte the generated text | a `Table.lean` edited by hand, so that Lean and the production code read different rows |
| `observed` | connect gate only: `connect/observed.json`, `Observed.lean`, `connect/alpha.sha256`, `factory.json` | no observed step; `connect/observed.json` not byte for byte the harness's one form; a row where production threw; `Observed.lean` not byte for byte the generated text; the abstraction the harness ran not the SHA-256 that `connect/alpha.sha256` approves; `factory.json` not freezing that file | an `Observed.lean` or an `observed.json` edited by hand; an abstraction changed without the person; a partial step taken for a handler |
| `build` | the files the gate read, written into its own tree | a Lean error, or a warning (the build runs with `--wfail`); a Lean process past its memory cap; no module to compile; a compiled file missing, or one nobody asked for | a proof that does not compile; a planted compiled file; a cache or a manifest that stands in for a build |
| `audit` | the compiled modules, through the auditor | the auditor does not build, crashes, prints lines that are not its protocol, prints other ids than the request calls for, or exits with a code its lines do not imply | a verdict read off a run that stopped half way |
| `kernel` | each compiled component module, through `leanchecker` | Lean's kernel rejects a declaration; `leanchecker` replays anything but the one module asked for | a theorem the kernel never saw, admitted with `debug.skipKernelTC` |
| `kernel-independent` | with `--paranoid`: an export of the component's constants | a kernel rejects the export or says nothing; on x86-64 Linux, Doppio gives anything but a yes; the export lacks a theorem the audit accepted, names another Lean or declares an axiom outside the allow-list | a fault in Lean's own kernel |
| `frozen-after` | every input file once more, and the listing of the folder and of the kit | a file changed, vanished or appeared while the gate ran | a verdict about files that are no longer the ones in the folder, because someone was still writing |
| `goals` | the audit lines `obligation:goal:<n>`, `obligation:goal-false:<n>` and `obligation:goal-refuted:<n>` | a goal that is not proven; any failing check above that is not one theorem's own line | "nearly done" read as done |
| `wrong-versions` | the audit lines `obligation:wrong:<name>` | a wrong version not proven wrong; with `requireWrongVersionPerGoal`, a goal no wrong version breaks | a goal that says nothing: no realistic mistake fails it |
| `rows` | proof gate: the rows in `approval.json`, the audit lines `obligation:decides:<n>` and `obligation:row:<k>`, the text of `Spec.lean` | `approval.json` could not be read; a goal's check is not tied to it; a frozen row is no longer decided by Lean as it was answered; the rows that still hold no longer clear a goal; a flag a row shows is not a field of `Spec.World` | a goal weakened after the freeze with both records forged around it; a check that stands for another goal; a row's world renamed so that the person read another word |
| `answers` | the audit lines `obligation:answer-no:…` and `obligation:answer-yes:…` | an answer for which neither theorem, or both, passed | a search tool's claim taken as checked |
| `observed-goals` | the audit lines `obligation:observed:goal:<n>` and `obligation:observed:goal-broken:<n>` | a goal that does not hold for the observed step: `broken` (Lean checked that the observed table breaks it, a finding about production) or `unproven` | a production step that breaks a goal, taken as tied because the Lean implementation is proven |

Three things hold for all of them:

- **The first failing check is the one to read.** Later failures often follow from it.
- **A check whose precondition failed is not run and says so**: `FAIL build not run: scan
  failed`. `build` is not run when `toolchain`, `kit` or `scan` failed or a listed file could
  not be read; `audit` when `build` or `manifest` failed; `kernel` and `kernel-independent`
  when `build` failed; `frozen` when `factory.json` could not be read. Every other check
  runs whatever failed before it.
- **The gate does not compile what the scan refused.** The scan is the one layer that keeps
  code from running while a file compiles.

What three of these checks do not show, stated where the check is:

- `toolchain` compares version strings. A modified toolchain that prints the right strings
  passes.
- `frozen` shows that the files are the recorded ones. The record sits in the same folder;
  whoever can rewrite a goal file can rewrite its line.
- `approval` shows that the freeze tool wrote the two records together. It does not show
  that the person it names was asked: the tool records the name it is given, and the
  checksum in the file is not a signature.

## The connect gate and the observed re-run

Step 13, the observed step. Production's own decision code is run by a harness over every
abstract state and call it can reach, through an abstraction α that a person approves; the
observed step table is `connect/observed.json`; `connect.ts observed` generates `Observed.lean`
from it, an `Observed.handler : Spec.Handler` by lookup; the writer proves
`Spec.Goal<n> Observed.handler` for each goal in `ObservedProofs.lean`, through `Bridge.holds`
where there is a bridge; and the connect gate checks those proofs. The formats are in
[workspace/factory/README.md](workspace/factory/README.md#connectobservedjson-and-observedlean).

What each part does, and who runs it:

| Part | Runs production code | What it shows |
| :-- | :-- | :-- |
| `observe.ts <component>` | yes: the adapter imports production's initial record and step | the table, written only when every concretization of an abstract state and a call gave the same next abstract state and response, every step twice, and every history up to the adapter's depth gave the table's steps; otherwise `OBSERVE refused (…)` |
| `connect.ts observed <component>` | no | `Observed.lean` is the table, generated from fixed lines and names the strict reader accepted |
| `make factory-connect-gate COMPONENT=<name>` | no | the gate's checks, with `observed` and `observed-goals`; nothing of `Impl` is compiled |
| `make observed-rerun COMPONENT=<name>` | yes | the harness, run again, writes `connect/observed.json` byte for byte: `OBSERVED-RERUN pass` |

**A green connect verdict says something about production only beside `OBSERVED-RERUN pass`
from the same run** of the same files. `make report` runs both itself, and so does the final
gate. The gate alone accepts a forged file in the harness's own form.

**The commit.** The harness records `git rev-parse HEAD` of the repository that holds the
adapter, and then requires the adapter's folder to be clean; the re-run requires the recorded
commit to exist and the folder to be unchanged since it. When the adapter's folder is in no
repository, or in one with no commit yet, the file records `"commit": null`, and every line
says so:

- the harness: `ok observe …, with no commit recorded (no repository around the adapter, or no commit yet)`;
- the gate's `observed` line: `… (2 abstract states, 2 calls, 4 rows, no production commit recorded); …`;
- the re-run: `ok observed-rerun the harness with no commit recorded (…) writes connect/observed.json byte for byte`;
- the generated `Observed.lean`, in its third line, and the report, in its section on production.

The re-run of such a file compares the bytes the working tree gives now, and nothing ties the
table to a version of the code. The sample is in that state: this repository has no commit.

**The approval of α.** `connect/alpha.sha256` holds one line, the SHA-256 of the adapter file
and its path, and `factory.json` lists it under `frozen`, so the person approves it at the freeze
and a changed adapter is a thaw. The `observed` check compares the hash the harness recorded with
it. The sample's was frozen again with the kit's own tools under its draft name.

**Not built.** Tables beyond 1,000 abstract states or 4,000 rows (the reader refuses them; at
1,000 states the generated module took 8 to 15 seconds to compile and the proofs by cases 21
seconds and 2.7 GB in the prototype's measurement), and calls that carry data (a call
constructor with an argument cannot be enumerated: the generated `match` does not compile).

**The final gate's time.** `make factory-final-gate` was run as one command on the arm64 Mac,
with the behaviour rows and the probe in the kit, and ended `FINAL GATE green` each time. Run
by an agent it took 8 minutes 16 seconds; run by the main session, with only light work beside
it, 9 minutes 44 seconds and 10 minutes 13 seconds. An agent's Bash command stops at ten
minutes, so no agent runs the final gate: CI runs it, split into jobs, and the person runs it
in a terminal. The gate agent runs `make factory-component-gates` instead; on the sample `bell`
it takes well under a minute. More in [TRUST.md](TRUST.md#never-run).

## The hermetic build

The gate reads every input once, into memory: `lean-toolchain`, `kit.sha256`, the kit's
Lean files and the component's files. Everything after that works on those bytes.

What is in the temporary tree, `<transient>/build/gate-XXXXXX/`:

| Path in the tree | What it is | Where it comes from |
| :-- | :-- | :-- |
| `ws/lean-toolchain` | the pin | written by the gate from `pins.ts`, not copied |
| `ws/factory/lean/` | the certificate library's sources | the bytes read from the kit |
| `ws/components/<name>/*.lean`, `Certs/*.lean` | the Lean modules this gate compiles, and no other file | the bytes read from the component |
| `ws/components/<name>/lakefile.toml` | the Lake configuration | generated by the gate for exactly those modules |
| `ws/factory/audit/` | the auditor's sources | the bytes read from the kit, written after the component is compiled |
| `helper/OwnExport.lean` | the exporter, paranoid level only | the bytes read from the kit, written just before it runs |
| `helper/doppio` | the checker Doppio, paranoid level on x86-64 Linux only | the bytes read from the kit, written after their SHA-256 was compared with `pins.ts` |
| `snapshot/<name>/` | every component file the gate read | for the checks that read text |
| `home/`, `lake-cache/` | empty folders | `HOME` and `LAKE_CACHE_DIR` of every child process |
| `request.json`, `inputs.sha256`, `export.ndjson` | the audit request, the input list, the export | written by the gate |

Never read and never copied: `.lake/`, `lake-manifest.json`, and the files a gate does not
look at (`REPORT.md`, `evidence.json`, `readback.json`, `tools/`, `connect/contracts/`). The
component's own `lakefile.toml` is in the snapshot, where it is compared with the generated
text, and never in `ws/`, where the build runs. The tree is removed afterwards unless
`--keep` is given; a kept tree is about 110 MB.

The generated lakefile, for the proof gate on `bell`:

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

The build command, run in `ws/components/<name>/`:

```
<ELAN_HOME>/bin/elan run leanprover/lean4:v4.36.0 lake build Component --wfail --keep-toolchain --no-ansi
```

Its whole environment, with nothing inherited:

| Variable | Value |
| :-- | :-- |
| `HOME` | `<tree>/home` |
| `ELAN_HOME` | the gate's own `ELAN_HOME` when that is an absolute path, otherwise `~/.elan` |
| `PATH` | `<ELAN_HOME>/bin:/usr/bin:/bin` |
| `LAKE_CACHE_DIR` | `<tree>/lake-cache` |
| `LAKE_ARTIFACT_CACHE` | `false` |
| `LAKE_NO_CACHE` | `true` |
| `LC_ALL`, `TZ` | `C`, `UTC` |

The gate reads three variables from its own environment and no other:
`FACTORY_TRANSIENT_DIR`, `ELAN_HOME` and `HOME`.

### Why each part is there

Each part answers something that was tried on Lean 4.36.0 and Lake 5.0.0 before the gate
was written. Those experiments are not part of this repository. Where a test of the kit
shows the same thing today, the table names it; the other rows rest on the experiments.

| Part of the recipe | What was found without it | A test of the kit that shows it |
| :-- | :-- | :-- |
| An empty tree, written from the bytes read | Lake reuses a compiled file planted in `.lake/build` and does not check it against its source, also with `--rehash` | none |
| `LAKE_ARTIFACT_CACHE=false` and a fresh `LAKE_CACHE_DIR` | Lake reads a cache kept with the toolchain by default; with a planted entry, a new copy of clean sources "built" with no module compiled and a theorem resting on a planted axiom | none |
| No `lake-manifest.json` is copied | a planted one sent the kit dependency to another folder without a word | the listing passes over the file: `tests/lean/component/lakefile.test.ts` |
| The gate writes the lakefile | `lakefile.lean` is preferred to `lakefile.toml` and runs code when it is loaded; an absolute `buildDir` used planted files outside the tree; `leanOptions`, `moreLeanArgs` and `weakLeanArgs` silenced the warning for `sorry`; `debug.skipKernelTC = true` there got `1 = 2` accepted; an unknown key is ignored without a word | `tests/lean/gate/red.test.ts`, "the lakefile route" |
| `elan run <pinned toolchain>`, `--keep-toolchain`, and one `lean-toolchain` written by the gate | elan takes the nearest `lean-toolchain` file; Lake rewrote the root's file when a dependency's was newer | none |
| Nothing inherited from the environment | `LAKE_OVERRIDE_LEAN` with a `LEAN_SYSROOT` that points at a wrapper made clean sources pass a false proof; `ELAN_TOOLCHAIN` picks a toolchain; an inherited `LEAN_PATH` reaches `lake env` | none |
| An empty `HOME` | Lake's sources name a configuration file in the home folder; this one was read, not tried | none |
| The target is named, and the compiled files are counted afterwards | a bare `lake build` exits 0 and builds nothing when there is no default target; a `.lean` file no root imports is never compiled | `tests/lean/component/lakefile.test.ts` |
| `--wfail` | `sorry` is a warning, and the build exits 0. It is a tripwire only: `set_option warn.sorry false` hides the warning, and `#guard_msgs (drop error) in` keeps a theorem whose proof failed, with a synthetic `sorry`, while the build prints no warning and no error. The scan refuses both (`option`, `hash-command`); behind it the audit's own walk for axioms is what counts: `FAIL obligation:top it rests on axioms outside the allow-list: sorryAx` | none: the gate stops a `sorry` earlier, at `scan`. The cheat suite's cases `sorry-warning-off` and `guard-msgs-drop-error` show the walk behind the scan |
| One tree per run | Lake takes no lock: two builds in one tree, or in two trees that share a dependency, each failed once in a few rounds | none |
| `weakLeanArgs = ["-M", "4096"]` | in the experiments a check over a plain list reached 7.4 GB before its time limit stopped it; past the cap a module fails with a positioned error, and the gate names the file | `tests/lean/gate/memory-cap.test.ts` |
| The auditor's sources are written after the component is compiled | nothing was found here; it is a precaution, so that nothing which runs during the component's build has the auditor's sources in front of it | none |
| The audit is a program of its own that loads compiled modules as data, started with `LEAN_SYSROOT`, `LEAN_PATH`, `LC_ALL` and `TZ` only | `#print axioms` answers from a table a module can forge and can be taken over by a macro; an `initialize` block runs in every Lean process that imports its module and can print a made-up result | `tests/lean/audit/cheats.test.ts`, "initializer" |

After the build the gate looks at what Lake left: exactly the modules it asked for, and in
the kit library's build folder nothing but the kit's own modules.

A failed build is reported without copying Lake's log, which holds timings and absolute
paths: the detail is the number of errors and the first one by file, line and column.

**This is not a sandbox.** The build runs with your rights. A file that gets code past the
scan can do what you can do.

## The auditor's lines

After `audit` the gate prints the auditor's own lines, under the auditor's ids and in its
order. The auditor loads the compiled modules as data, elaborates no component text and
runs no component code. Its README states each check in full; this is the short form.

| Id | It is ok when | The cheat it is there for |
| :-- | :-- | :-- |
| `request` | the request file was read and parsed | |
| `load` | every component module has a compiled file written by this Lean, and they load together | compiled files from another toolchain |
| `obligation:<id>` | the theorem exists, is a theorem, has no universe parameter, is declared in a component module (an answer of the evidence gate in its own certificate module, `Certs.<Q>_<switch or all>`; a theorem of the connect gate in `ObservedProofs`), has exactly the expected statement, and every axiom it reaches is on the allow-list | a statement that only reads like the approved one (a shadowing namespace, a notation, an alias); `sorry`; `native_decide`; an axiom of the writer's; a theorem that is not there; an answer filed in another certificate file than its own |
| `obligation-absent:<id>` | always; printed in place of `obligation:<id>` when an optional theorem is not declared | an absent theorem counted as proven: it has its own id so that it never is |
| `spec:<constant>` | the constant is declared in a frozen module, and so is everything its meaning rests on, apart from the kit and the toolchain; the constants are the approved statements and, with rows, every call and answer a decided row names | a goal whose words are frozen and whose meaning is in a file a writer can change; a row whose words name a constant of the writer's that only reads like a call |
| `declared:<constant>` | the constant is declared in the module the request names; the evidence gate names `Model` for everything `model.json` names, the connect gate `Observed` for `Observed.handler` | a machine or a question declared in a certificate file, where nobody reads it as the model; a handler of the writer's own taken for production's observed step |
| `conjunction` | `Spec.Goals` is exactly the goals joined by "and", in order | a top statement that leaves a goal out |
| `doc:<constant>` | read with the frozen modules alone, the constant has a doc string | a keyword line inside a comment or a string, which the text check reads as a real one |
| `imports` | every loaded module is a component module, a kit module, or under `Init` or `Std`; the bridge reaches only `Spec`, and so does `Observed` in the connect gate and `Check` in the proof gate; the gate's `Rows` reaches only `Spec` and `Check` | `import Lean`, which gives a file the means to rewrite what it records about itself; a design proof that looks at the implementation; a check written about the implementation |
| `closed-world` | every loaded module outside the toolchain is listed or is the kit's | a module loaded from somewhere else |
| `replay` | Lean's kernel accepts again every constant of the component and of the kit | a declaration added with the kernel check off |
| `flags` | no constant of a written or generated module is an axiom, opaque, unsafe, partial, an initializer, or carries `implemented_by` or `extern` | compiled code that differs from the definition that was proven |
| `tables` | no written or generated module carries an extension table outside the allow-list | a macro, new syntax, an elaborator, an initializer, however the source spelled it |

The gate holds two kinds of line to more than the auditor's line says, and adds words to a
third:

- A `doc:<constant>` line stays ok only when the compiled doc string is, character for
  character, the keyword line the text of `Spec.lean` puts above that constant. This ties
  the `sentences` check, which reads text, to what Lean compiled.
- An ok `obligation:` line whose statement names a constant under `Factory.` is failed when
  the kit module `Factory.Statements` was not compiled into the tree. The auditor makes the
  same check itself; the gate repeats it from what Lake compiled, on purpose.
- A failing `obligation:` line whose statement differs from the expected one only in
  characters outside ASCII says which, by code point: `…; the two differ only where a
  character is not ASCII: character 12 is U+0399 where U+0049 is expected`. A Greek capital
  iota and a Latin capital I print alike. The words change no line's outcome.

The `audit` line itself is ok when the auditor ran by its protocol, also when one of its
lines failed. The failing line is then the first failing check.

## The kernel re-check and the independent kernels

**`kernel`** runs `leanchecker -v <module>` once per compiled component module. It is Lean's
own kernel, the one that compiled the files: it catches a declaration the kernel never saw,
not a fault in that kernel. One process per module is deliberate. When the gate was built,
`leanchecker` 4.36.0 given several modules crashed in 10 of 30 runs over the gate's evidence
fixture, and given one module it passed 54 of 54; that count was not repeated for this
document. The kit library's modules are not replayed here, because
`leanchecker` matches module names by prefix and the root module `Factory` is a prefix of
all the others; the auditor's `replay` line re-checks them with the same kernel.

**`kernel-independent`** runs only with `--paranoid`:

1. The gate's own exporter, `factory/src/gate/lean/OwnExport.lean`, writes every
   constant of the component's modules, closed under what they depend on, to an export
   file. It loads the modules as data and runs no component code. It runs the toolchain's
   compiled copy of the export library; nothing is built or cached for it, and
   `tests/lean/gate/paranoid.test.ts` holds the compiled and the interpreted export to the
   same bytes.
2. The gate reads the export back. It must name the pinned Lean commit, hold every theorem
   whose audit line passed, and declare no axiom outside the allow-list. Every checker
   accepts an empty export, so "the kernels accepted the file" means nothing before this.
   The read-back checks names, axioms and the Lean commit, not statements.
3. `lake check --from-export <file> --paranoid` runs the kernels. The gate requires an
   "accepts" line from each of `Lean default`, `Lean paranoid`, `con-leche`, `con-ron`,
   `lean4lean` and `nanoda`. The first two are Lean's own kernel. The other four are not,
   and they hold three sets of rules, not four: `con-ron` is `con-leche` in Rust. A kernel
   that says nothing is a failure.
4. On x86-64 Linux, and only after the six accepted, the gate runs Doppio on the same
   export file. It is a checker whose exact bytes have a Lean proof by its authors, which
   this kit has not checked, and it follows `con-leche`'s rules. Exit 0 with the line
   `verdict 0` is the only yes; 1 is rejected, 2 declined, 3 no claim and 125 no verdict,
   and each of these turns the check red. It runs without a sandbox for at most 10 minutes.
   It accepts an empty file, so it runs only after point 2. No cache, download or retry is
   involved.

**On macOS the paranoid level runs without a sandbox.** Lake sandboxes those kernels with
Linux bubblewrap. Where there is none, the gate has to pass `--inadvisably-no-sandbox`, of
which Lake's own help says: "This can compromise the result fully and is only advised for
expert users." The check line says so every time, on success and on failure:

```
ok kernel-independent the gate exported the 6 component modules with everything they depend on (595 declaration records, axioms propext); it holds all 6 audited theorems; accepted by Lean default, Lean paranoid, con-leche, con-ron, lean4lean, nanoda; run with --inadvisably-no-sandbox: Lake's sandbox needs Linux bubblewrap, so on this machine the checkers ran without one; Doppio did not run: it needs x86-64 Linux, so this verdict says nothing about it
```

**On Linux the six kernels have run in CI only.** The code passes no flag there, and
their part of the line ends `run inside Lake's bubblewrap sandbox`. What follows depends on
the machine. Where it is not x86-64, the line goes on with
`; Doppio did not run: it needs x86-64 Linux, so this verdict says nothing about it`. On
x86-64 Linux, after a yes, it goes on with:

```
; Doppio accepted the same export file (exit 0), run without a sandbox on a machine that reports x86-64 Linux; the program has the SHA-256 ad803a392c206e5ace44983dac0fac5e2b6b59371b280e47b41e69c58fa17bfa, the one its authors' Lean theorem names; that theorem assumes a real x86-64 processor and a real Linux, which an emulator would imitate and this gate does not check; it follows con-leche's rules, so it is no separate opinion on them
```

Doppio too has run in CI only: on commit 18f7fad it accepted the sample's exports of the proof,
evidence and connect gates on GitHub's Ubuntu runner ([CONTAINER.md](CONTAINER.md#ci)). Whether
bubblewrap starts in the container rests on reading, not on a run; see
[CONTAINER.md](CONTAINER.md#the-sandbox-inside-the-container).

## How goal statuses and answers are derived

One rule, in `factory/src/gate/outcome.ts`: **a theorem counts when its own line
`obligation:<id>` is ok and every check above the summary that is not such a line is ok
too.** Those other checks are the ground the line stands on. An edited goal file, a build the gate did not
make or a kernel that refused a declaration each mean that an ok line may not say what it
seems to. With the ground broken, the summary reads

```
FAIL goals not established: the check frozen failed, and no theorem counts on that ground
```

and the verdict file lists every goal as `unproven`, every wrong version as not proven and
every answer as `unchecked`.

With the ground whole:

| What | Status | When |
| :-- | :-- | :-- |
| a goal | `proven` | `obligation:goal:<n>` is ok |
| | `false as written` | `obligation:goal-false:<n>` is ok: the theorem `<goal theorem>_false` has the statement `Factory.FalseAsWritten <implementation type> <goal statement>` |
| | `refuted for this implementation` | `obligation:goal-refuted:<n>` is ok: the theorem `<goal theorem>_refuted` has the statement `Not (<goal statement> <implementation>)`, a history Lean checked on which this implementation breaks the goal (the probe prints its proof) |
| | `unproven` | none of the three; or a proof beside either of the other two, which the gate reports as a contradiction |
| a goal, for the observed step | `holds` | `obligation:observed:goal:<n>` is ok |
| | `broken` | `obligation:observed:goal-broken:<n>` is ok: the theorem `ObservedProofs.goal<n>_broken` has the statement `Not (<goal statement> Observed.handler)` |
| | `unproven` | neither, or both |
| a wrong version | proven wrong | `obligation:wrong:<name>` is ok |
| an answer | `no` | exactly `obligation:answer-no:<Q>:<switch or all>` is ok |
| | `yes` | exactly `obligation:answer-yes:<Q>:<switch or all>` is ok |
| | `unchecked` | neither, or both |

`goals` is ok only when every goal is `proven`: a goal that is false as written, or refuted for
this implementation, is reported as that, and the gate stays red. `observed-goals` is ok only when every goal `holds`: a goal
that production's observed step breaks is reported as `broken`, and the connect gate stays red. An optional theorem that is absent prints
`ok obligation-absent:<id> …`; it fails nothing and counts for nothing.

The statements for the answers are built from `model.json`. `evidence.json`, the search
tool's own record, is never read by a gate.

## The behaviour rows

Before the freeze the person answers rows of concrete behaviour blind, "should this happen?":
a world (its flags), the calls in order, the answers, one per call. Lean decides each row from the
goals and a tool compares; a goal is cleared only through rows, or by the person's explicit choice
to approve it without rows. The prose reading of `read-back.ts` stays, and may only block. The
person's steps are in [WORKFLOW.md](WORKFLOW.md); the tool, `rows.ts`, and the record, `rows.json`,
in [the factory README](workspace/factory/README.md).

**How Lean decides a row.** The writer's `Check.lean` declares, per goal N that fits, a check of
one history `Check.ok<N>` and a theorem `Check.goal<N>` that the goal holds exactly when every
admitted world passes the check (`Factory.Decides`). From it, a row is proven

- forbidden by goal N: `Factory.Forbids … Spec.Goal<N> Rows.calls_<k> Rows.answers_<k>`, every
  implementation that gives the row breaks goal N; through the row's own history, a shorter part
  of it (an implementation answers each call before it sees the next), or one more call after
  which every answer breaks the goal;
- allowed up to n calls: `Factory.AllowedUpTo … <checks> Rows.bound Rows.calls_<k> Rows.answers_<k>`,
  one implementation (a table the tool found, checked by `decide +kernel`) gives the row and passes
  the checks of every goal cleared through rows on every history of at most n calls. Longer
  histories are not checked.

**What the gate does.** From `approval.json` alone (never `rows.json`, which can change after the
freeze), the proof gate renders `Rows.lean` into its own tree and requires, per goal cleared
through rows, `obligation:decides:<n>` (`Check.goal<N>`, declared in `Check`), and per frozen row
Lean decided and the answer agrees with, `obligation:row:<k>` (`Rows.row_<k>`, declared in
`Rows`), with the statement the person's frozen answer calls for. A row whose theorem no longer
compiles is left out and the build run again, so that its own line fails and the rest stand. The
summary check `rows` reads them:

```
ok rows 14 of 14 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 4 forbidden by it, rows 9 and 5 on either side of its line; …
```

A goal weakened after the freeze, with `frozen.sha256` and `approval.json` forged around it,
passes `frozen` and `approval`, and fails here, row by row, with the answer given at the freeze
beside what Lean no longer shows (`tests/lean/rows/rows.test.ts`).

**Partial Check.** A goal that does not fit the row form (it reads a view of the memory other than
the answers, compares two histories, speaks of what must happen eventually, or ranges over
unbounded data in the world) has no `Check.ok<N>` and no `Check.goal<N>`. The person approves it
with `--choice without-rows`; it then has no `decides` line, an allowed row meets the checks of the
other goals only (`Factory.both` joins them), and the record, the `rows` line and the report say
`approved without rows by <name>`.

**Blind, by construction.** Before the last answer nothing a reader of the session can open shows
a verdict or a reason: `rows.json` holds no hint and no witness while a row is unanswered (its
strict reader refuses one that does), why a row was picked is never written, the numbers of
generated rows follow their words and not the order they were picked in, the driver's table stays
in memory, and `rows.ts check` decides nothing until every row is answered. What the gate checks
is the frozen record; whether the person was asked blind rests on the main session and the guard.

**The probe** (`probe.ts`) is no part of the gate. It runs the component's compiled Lean in a
scratch tree and prints, per goal with a check, a counterexample for the implementation, each rule
removed and each wrong version, each with a proof Lean checked. Its "none up to k calls" is the
tool's claim; a counterexample counts once its proof is in a file the gate reads: a wrong
version's `_breaks_goal<N>`, or `<goal theorem>_refuted` (`obligation:goal-refuted:<n>`).

## The verdict file

`--json <file>` writes one JSON object with sorted keys and a final newline: eleven keys, and
for the connect gate a twelfth, `observed`:

| Field | Holds |
| :-- | :-- |
| `factory` | `1` |
| `component` | the component's name |
| `gate` | `proof`, `evidence` or `connect` |
| `verdict` | `green` or `red`. Green means at least one check and every check ok |
| `level` | `paranoid` exactly when `--paranoid` was given, otherwise `standard` |
| `checks` | every printed line in order, each with `id`, `ok` and `detail` |
| `goals` | proof gate: one entry per goal, `id` and `status` (`proven`, `false as written`, `refuted for this implementation` or `unproven`). Empty for the evidence gate |
| `wrong` | proof gate: one entry per wrong version, `name`, `goal` and `proven` |
| `answers` | evidence gate: one entry per question and machine, `question`, `without` (`null` for the full machine) and `answer` |
| `observed` | connect gate only, and absent from the other two: one entry per goal, `goal` and `status` (`holds`, `broken` or `unproven`) |
| `lean` | the version `lean --version` printed, or `unknown` |
| `inputs` | SHA-256 over the list of every file the gate read |

It holds no time, no duration and no absolute path, so two runs over the same files write
the same bytes. `tests/lean/gate/green.test.ts` runs two copies in two folders and compares.

The input list has one line `<sha256><2 spaces><label>` per file, sorted by label:
`lean-toolchain`, `factory/kit.sha256`, the 25 kit files, and of the component every
`.lean` file, `factory.json`, `goals.md`, `world.md`, `frozen.sha256`, `approval.json`,
`lakefile.toml`, `wrong.json`, `connect/table.json` when there is one, `model.json` for the
evidence gate, `connect/observed.json` and `connect/alpha.sha256` for the connect gate, and
every path the manifest freezes. With `--keep` the list is in the tree as
`inputs.sha256`, and from `workspace/` both of these hold for the default components folder:

```sh
shasum -a 256 -c <tree>/inputs.sha256
shasum -a 256 <tree>/inputs.sha256
```

The first re-checks every input file; the second prints the verdict's `inputs` value.

Two limits of a verdict file:

- **It is a file like any other.** A file written by hand in this form reads like one the
  gate wrote. `make report` therefore never reads one it finds: it runs the gates itself,
  into a folder of its own, and removes it.
- **It says nothing about the files after the run.** Run the gate again and compare
  `inputs`.

## Diagnosing a red verdict

In Claude Code, `/gate <component>` finds the first failing check, says what it means and
names who acts next: the writer for a proof, the person for anything frozen, the kit or the
toolchain. It changes no file.

By hand:

1. Read the first line that starts with `FAIL`. For a goal edited after approval:

   ```
   FAIL frozen goals.md has changed since it was frozen
   ok approval approved by sample draft, no person approved it: 2 goals, 5 frozen files
   FAIL sentences goals.md line 1: goal 1 is not word for word the "Goal 1:" line of Spec.lean (line 49); they first differ at character 16
   …
   FAIL goals not established: the check frozen failed, and no theorem counts on that ground
   FAIL wrong-versions not established: the check frozen failed, and no theorem counts on that ground
   VERDICT red
   ```

   The one to read is `frozen`. The two at the end follow from it.
2. For a `build` failure, the detail holds the first error by file, line and column.
   `make build COMPONENT=<name>` compiles the same files the same way and is quicker to
   repeat; its answer is never a verdict.
3. For a `scan` failure, `node factory/bin/scan.ts <file>` lists every finding with
   what to write instead.
4. For an auditor line, the detail says what was expected. The auditor's README has the
   full meaning of each id.
5. To look at what the gate built, run it with `--keep` and open the tree: the snapshot,
   the generated lakefile, `request.json`.

No `VERDICT` line is not a red: the gate could not run. Never re-run a gate hoping for
another answer; the one exception is `frozen-after`, where the files themselves were
changing.

## The kit hash and `make kit-freeze`

`factory/kit.sha256` lists, as `<64 hex><2 spaces><path>`, every `*.lean` and
`lakefile.toml` under the kit's `lean/`, `audit/` and `src/gate/lean/`: 25 files today. The
`kit` check reads it strictly and fails on a changed file, a missing file and a file that
is not listed. With `kit` red the gate compiles nothing, for every component.

After a deliberate change to one of those files:

```sh
node factory/bin/kit-freeze.ts --check
make kit-freeze
```

The first writes nothing and exits 1 when the record is not current. The second writes the
record. Review the diff of `kit.sha256` together with the diff of the Lean files: the
record means something only while it is under version control. The guard refuses
`make kit-freeze` to every factory agent ([GUARD.md](GUARD.md)).

What the record does not cover: the TypeScript of the gate. A change there shows in version
control and nowhere else.

After a change to the kit's Lean files the sample's stored report is stale as well, because
a verdict's `inputs` covers the kit: `make report COMPONENT=bell` writes it again.

## Adding a check

1. **Write the failing test first.** For a check that reads text, a fast test beside
   `factory/tests/gate/text-checks.test.ts`. For the gate as a whole, a red case in
   `factory/tests/lean/gate/red.test.ts`: an overlay folder under
   `factory/tests/lean/gate/fixtures/cases/` over the honest `bell` layer, with the
   first failing id pinned. Plant the fault the check is for and see the test fail for the
   right reason.
2. Add the id at its place in the expected order: `GATE_IDS` in
   `factory/tests/lean/gate/harness.ts` and the lists in
   `factory/tests/lean/gate/green.test.ts`.
3. Write the check as a function that returns `{ id, ok, detail }`, with a one-line detail
   and no absolute path, and call it at its place in `judge` in
   `factory/src/gate/run-gate.ts`. The order is part of what a verdict means.
4. If it reads a file the gate did not read before, add the file to `ALWAYS_READ` in
   `factory/src/gate/component-inputs.ts`. The file is then an input: it is in the
   snapshot, in the verdict's `inputs` and in `frozen-after`.
5. If the build must not start when it fails, add its id to the `blockers` in `judge`.
   Nothing else is needed for the summary: any failing check whose id does not start with
   `obligation:` breaks the ground for every theorem.
6. Describe it here, in the header comment of `factory/bin/gate.ts` and in
   `.claude/commands/gate.md`, which tells a person who acts next.
7. Run `make test`, then `make test-lean AREA=gate`.

A check may only ever turn a verdict red. A change that lets something through that was
refused before is a change to what a green verdict means, and belongs in a review.

## What the gate does not catch

- **A weak or empty goal.** The gate checks that the statement is the approved one, not
  that the approved one says enough. That is what the read-back, the breaker and the wrong
  versions are for.
- **A model that does not match the world.** An answer holds in the model, within its
  bounds ([EVIDENCE.md](EVIDENCE.md)).
- **The production code.** Proven means the Lean version. `table` ties one data file to
  one Lean file and nothing more, and the gate never runs a contract test. The connect gate
  proves the goals of the table in `connect/observed.json` and never runs production: whether
  that table is what production does is the observed re-run's, and a file in the harness's own
  byte form that it did not write is green at the gate (the cheat suite's known limit
  `observed-json-forged`).
- **Who approved.** `approval` and `frozen` show two records that agree. Someone who can
  run `freeze.ts` can write both; that a person was asked rests on the guard and on
  version control.
- **Who answered the rows, and whether blind.** The gate decides every frozen row again as it
  was answered; who answered, and whether a verdict was shown first, are in the record as
  `rows.ts` was told. An answer marked as an agent's draft says so on the `rows` line. A second
  freeze with the kit's tools, its rows answered again, is a second approval to the gate.
- **Behaviour past the bound.** "Allowed" is checked up to the rows' bound only, and only the
  rows that were asked are decided: a goal's line between them is checked at those rows.
- **A modified toolchain** that prints the right version strings.
- **Its own program.** `kit.sha256` covers the kit's Lean, not the TypeScript. A process
  with your rights can change the gate, elan or the environment the gate starts from.
- **Code that runs during the build and that the scan did not see.** The scan's list of
  tactic and constant names is a deny-list and can miss a new one. Such code leaves no
  trace in a compiled file, so the auditor cannot see that it ran.
- **A build that takes long.** The build has no time limit but the gate's own, 60 minutes
  (`TIMEOUT_MS` in `factory/src/gate/pins.ts`). In a test round a `macro_rules` loop,
  which the scan refuses, ran for 265 seconds with the scan taken out, and the build ended red
  with `lake build was stopped by SIGTERM`. A slow build turns a verdict red or makes it late;
  it never turns one green.
- **What the model's names mean.** The evidence gate checks statements about the constants
  `model.json` names, and holds them to the module `Model`. What they mean is whatever Lean
  made of `Model.lean`, with every name and instance in scope; that it is what the sentences
  of `model.json` say is a person's reading ([EVIDENCE.md](EVIDENCE.md#limits)).
- **A wrong version that is not the mistake its sentence describes.** The theorem is held to
  the constant `wrong.json` names. A constant that keeps the name and becomes another, easier
  mistake passes; the report prints the sentence beside the name for a person to compare.
- **A fault in Lean's kernel**, at the standard level. The paranoid level adds four
  kernels, on macOS without a sandbox, and Doppio on x86-64 Linux.
- **What the search tool claims beside its certificates.** That a count of states is exact
  and that a trace is the shortest are never checked.
- **Other machines.** Everything here was run on macOS arm64, apart from CI on GitHub's
  Ubuntu runner, where the kit's tests, the final gate and the component gates passed. No gate
  goal was run by hand on Linux, and the container was never run.

The gate catches mistakes and shortcuts. It is not a sandbox against a determined attacker.
