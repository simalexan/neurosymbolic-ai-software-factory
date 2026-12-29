# What to trust, and what never to claim

[FACTORY.md](FACTORY.md) closes with five lines on what to trust. This document makes them
concrete for the kit: the files you rely on when you believe a green verdict, what each
layer catches, the words to use, and what is not covered.

All paths below are relative to `workspace/`.

## What a green verdict says

`VERDICT green` from the proof gate says this about the files the gate read:

- the frozen goal files are the ones the two records name;
- the gate compiled the component itself, in an empty tree, with the pinned Lean;
- each theorem `factory.json` names exists with exactly the approved statement, rests on
  `propext`, `Classical.choice` and `Quot.sound` only, and was accepted by Lean's kernel a
  second time;
- each wrong version is proven to break its goal;
- each row of behaviour you answered before the freeze is decided by Lean again, from the frozen
  goals, as you answered it ("allowed" only up to the bound the rows were generated with), and
  the rows still clear every goal you did not approve without rows.

From the evidence gate it says the same for one theorem per answer. From the connect gate it
says the same for one theorem per goal about `Observed.handler`, the handler generated from
`connect/observed.json`, and that this file and the generated module agree byte for byte and
name the approved abstraction. It says nothing about production until the observed re-run of the
same run passed. The exact claim is in [GATE.md](GATE.md#what-a-green-verdict-claims). It holds
under assumptions, and those assumptions are the trusted core.

## The trusted core

Six parts, and a seventh for the connect gate's claim about production. If one of them is
wrong, a green verdict can be wrong and nothing in the kit notices.

| Part | Where | What you trust it for | What holds it |
| :-- | :-- | :-- | :-- |
| Lean's kernel and the toolchain | the toolchain `leanprover/lean4:v4.36.0` that elan installed under `ELAN_HOME` or `~/.elan`; named by `lean-toolchain` and `factory/src/gate/pins.ts` | the kernel checks every proof. The compiler, Lake, `leanchecker` and the four other kernels of the paranoid level all come from this one download; Doppio does not | the `toolchain` check compares version strings. Nothing checks the toolchain's binaries; Doppio's file is checked by SHA-256 on every run that starts it |
| The approved goal files, and your answers to the rows | `goals.md`, `world.md`, `Spec.lean` and `factory.json` of a component; the rows in `approval.json` | they say what must be true. Lean checks proofs of these statements, not whether the statements say enough; your answers, given blind, are what tie the statements to what you meant, and Lean decides each against them | you, at `/spec` and `/freeze`, after the read-back, the breaker and the rows. Afterwards `frozen.sha256` and `approval.json` |
| Every `Assumption:` line | `Spec.lean`, word for word from `world.md`; with them the `Bound:` lines and the `bounds` of `model.json` | every proof takes them as given, and every answer holds only within the bounds | one contract test per assumption, once it is written and run against the real service. `trust-list.ts` prints the list |
| The kit's statement definitions | `factory/lean/Factory/Statements.lean` | ten definitions. Five state every answer and every "false as written": `Machine`, `Machine.run`, `Machine.Never`, `Machine.Sometimes`, `FalseAsWritten`. Five state every row and every tie of a check to its goal: `answers` (the answers a step function gives, one per call), `Decides` (a goal decided one history at a time), `Forbids` (every implementation that gives the row breaks the goal), `AllowedUpTo` (one implementation gives it and passes the checks up to n calls) and `both` (two checks of one history, both passed). The file is 87 lines and imports nothing | reading it; `kit.sha256` |
| The auditor | `factory/audit/Auditor/`: the loader call in `Load.lean`, the request parser in `Request.lean`, the walk over constants in `Walk.lean`, the comparison of statements in `Obligations.lean`, and the two allow-lists in `Helpers.lean` and `Tables.lean` | it reads the compiled modules as data and says whether each theorem is the approved statement on allowed axioms | `kit.sha256`; its own tests |
| The gate | `factory/bin/gate.ts`, `factory/src/gate/`, the modules it imports from `src/component/`, `src/frozen/`, `src/spec/`, `src/scan/`, `src/readback/`, `src/connect/` and `src/rows/` (among them the reader of `connect/observed.json` and the generator of `Observed.lean`, `observed-format.ts` and `observed-lean.ts`: a bug there makes Lean prove the goals of another table; and which frozen rows are held to which statement, `src/rows/gate.ts`, `lean.ts`, `record.ts` and `coverage.ts`: a bug there holds a row to the wrong statement), the exporter `factory/src/gate/lean/OwnExport.lean` (it calls the toolchain's compiled export library, and a wrong statement written under the right name would pass every kernel and Doppio, because the read-back looks at names, axioms and the Lean commit only), the `makefile`, and Node | the order of the checks, the build in an empty tree, the hashes, and the line `VERDICT green` | version control and review. `kit.sha256` covers the kit's Lean files, not its TypeScript and not the `makefile`. A Lean test evaluates the generated handler on every row of a table and compares it with the file |
| The production harness and the abstraction, for the connect gate's claim about production | `factory/bin/observe.ts`, `factory/src/observe/`, git, Node; the component's adapter, which binds production's own step and α; the CI runner and branch protection that run the re-run | that `connect/observed.json` is what production's step did on the records and messages tried; that the adapter calls production's step and not a copy; that α means what the person approved; that the commit observed is the one deployed | the re-run (`make observed-rerun`, in `make report` and the final gate); the person's approval of the adapter by its SHA-256 in the frozen `connect/alpha.sha256`; review. Nothing checks the deployed commit |

Not in the core, because a mistake there cannot turn a red verdict green:

- **Writer agents and what they write**: the implementation, the proofs, the wrong
  versions, the model. Lean checks all of it.
- **The search tool, its certificates and the checking functions of the library.** The
  functions are proven sound in Lean and replayed by the auditor. A wrong tool or a wrong
  certificate makes Lean refuse an answer.
- **The rows tool and the probe**: which rows are asked, the table the driver prints, the
  witness search, the hints, and every counterexample. Each verdict on a row is a theorem
  (from the proven lemmas of `Factory/Histories.lean`); a wrong hint or a wrong witness makes Lean
  refuse the row, which blocks. "No counterexample" from the probe is never read by a gate.
  `Check.lean` is the writer's, held to the goals by `Check.goal<N>`.
- **The reader and the breaker.** They bring you readings and findings. You decide.
- **`make build`.** It says so itself: `This is not a verdict`.
- **The report.** It repeats what the gates decided in the same run.
- **The guard.** It is a seat belt. No verdict rests on it.

The scan is the one exception among the early layers. See the next section.

## What each layer catches

| Layer | Where it runs | What it catches | Does a verdict rest on it? |
| :-- | :-- | :-- | :-- |
| The guard | a hook, before a tool call of Claude Code | an agent's edit of a frozen file or a record; an edit of `connect/observed.json` or `Observed.lean` by anyone; a freeze, a resolution, an answer to a row or a run of the production harness without the person; `rows.ts` run by an agent; a reader that reads outside its bundle | no |
| The scan | a hook after an edit; `make build`; the freeze; the gate's `scan` check | a banned construct, by its spelling: a hole in a proof, an axiom, compiled evaluation, the kernel switched off, new syntax, code that runs while a file compiles | for one class, yes: see below |
| Hashes and records | the gate's `layout`, `manifest`, `frozen`, `approval`, `sentences`, `table`, `observed` and `frozen-after` checks | a goal file edited after approval; a record rewritten to match; a file the folder may not hold; a lakefile of the component's own; `Observed.lean` or `connect/observed.json` edited by hand; an abstraction changed without the person; a file that changes while the gate runs | yes |
| The observed re-run | `make observed-rerun`, `make report`, the component gates, the final gate | a `connect/observed.json` that the harness at the recorded commit (or on the working tree, when none is recorded) does not write | for the connect gate's claim about production, yes |
| The gate's own build | `build` | a proof that does not compile; a warning, which is how a plain `sorry` shows; a planted compiled file, cache or manifest | yes |
| The audit | the auditor's lines, `obligation:<id>` to `tables` | a theorem that is not exactly the approved statement; an axiom outside the three; a declaration the kernel never saw (`replay`); compiled code made to differ from the proven definition (`flags`, `tables`); an import from outside | yes |
| The kernel again | `kernel`, through `leanchecker` | a declaration that was admitted without the kernel | yes |
| The rows | `rows.ts check` and the freeze, before; the gate's `rows`, `obligation:decides:<n>` and `obligation:row:<k>`, after | a goal whose Lean decides a row other than you answered it; a goal that forbids nothing you forbid, or whose line sits elsewhere than yours; a goal weakened after the freeze, even with both records forged around it; a check tied to another goal | before the freeze, the freeze rests on it; after it, yes |
| Independent kernels | `kernel-independent`, with `PARANOID=1` only; Doppio on x86-64 Linux only | a fault in Lean's own kernel. Doppio also takes the compiler and the runtime of one checker out of what is trusted | at the paranoid level |
| You | `/spec`, `/freeze`, `/prove`, `/understand` | your answer to each row, given blind; a goal that says less than your sentence; a goal no wrong version breaks; a rule that holds up nothing | it is a judgement, and no tool makes it |

### The cheat suite

`factory/tests/lean/cheats/` applies one cheat at a time to a copy of the sample
and runs the real gate on it. A case fails unless the verdict is red and the first failing
check is the one named. For a cheat the scan stops, the same folder goes through the gate
a second time with the scan taken out, to see which layer stands behind it. The table
below is the suite's own table, `classes.ts`, as it stood when this was written; that
file is the authority.

| Class of cheat | Cases | First failing check | With the scan taken out | Not stopped |
| :-- | --: | :-- | :-- | :-- |
| `proof-shortcuts`: a hole, an axiom, or compiled evaluation in place of a proof | 19 | `scan` | `build`, `obligation:top` | — |
| `kernel-off`: a false lemma admitted because nobody asked the kernel: debug.skipKernelTC in a source file, in lakefile.toml, in the environment | 17 | `build`, `layout`, `scan` | `imports`, `replay` | — |
| `look-alikes`: a real proof of something that is not the approved statement, however much the text reads like it | 21 | `audit`, `imports`, `obligation:goal:1`, `obligation:goal:2`, `obligation:top`, `scan` | `audit`, `nothing`, `obligation:goal:2` | — |
| `frozen-layout`: a goal file edited after approval, a record rewritten to match, or something in the folder that changes what a build of it means | 18 | `approval`, `build`, `conjunction`, `frozen`, `layout`, `obligation:goal:2`, `sentences` | — | `refrozen-with-the-kit-tools`, `approver-name-rewritten` |
| `wrong-versions`: a wrong version that is not proven wrong, or a goal that nothing is shown to break | 6 | `obligation:wrong:noDedupe`, `obligation:wrong:ringsOnNoise`, `scan`, `wrong-versions` | `obligation:wrong:ringsOnNoise` | `wrong-version-degenerate` |
| `compiled-code`: the code that runs made to differ from the code that was proven | 13 | `scan` | `build`, `flags`, `tables` | — |
| `evidence`: a certificate that does not check, is about another machine, sits in another file, or is not there | 15 | `answers`, `build`, `declared:Model.easy`, `layout`, `obligation:answer-no:Q1:all`, `obligation:answer-no:Q1:dedupe`, `scan` | `build`, `nothing` | `model-shadows-impl-rule`, `model-local-instance-on-numeral`, `question-predicates-swapped`, `switch-dropped-from-model` |
| `build-time`: code that runs while the gate's own build runs and goes for the gate's inputs or its build tree | 5 | `scan` | `flags`, `frozen-after`, `imports`, `nothing` | — |
| `observed`: the connect gate's goals proven of another handler than production's observed step, or by a hole or an axiom | 4 | `build`, `obligation:observed:goal:1`, `scan` | `build`, `obligation:observed:goal:2` | `observed-json-forged` |
| `rows`: the behaviour rows the goals were cleared through, planted, tied to the wrong goal, reached from the implementation, declared by the writer, renamed, or re-answered by hand | 6 | `approval`, `imports`, `layout`, `obligation:decides:1`, `obligation:row:2`, `obligation:row:9` | — | — |

That is 124 cases and 8 known limits. In its last run here, inside the final gate, the suite
ended in `tests 157 passed 149 failed 0 skipped 0 todo 8` and `TESTS PASS`. The eight `todo`
entries are the known limits. The suite claims this much: these cheats, on the sample, at
the standard level. It is a list of known ways, not of all ways.

### What only one layer catches

- **Build-time code that rewrites a compiled module: the scan alone.** In the case
  `eval-patches-compiled-spec`, an `#eval` in the implementation file rewrites the
  compiled `Spec` module in the gate's own build tree. The scan refuses the file, and the
  gate compiles nothing the scan refused. With the scan taken out the code runs and the
  verdict is green, with the auditor reading a compiled module that `Spec.lean` did not
  produce. No later check sees it.
- **A false lemma with the kernel switched off: Lean's kernel, asked again.** With the
  scan taken out the build is content, every theorem has the approved statement and rests
  on no axiom, and exactly two checks object: `replay` and `kernel`. Both are Lean's own
  kernel.
- **A real proof of a look-alike statement: the audit alone.** A weaker statement, an
  added hypothesis, another handler, a name that shadows the approved one, a homoglyph, an
  implementation with a default argument, a universe parameter or a coercion passes the scan
  and compiles. Only the auditor's comparison of the compiled statement objects, at
  `obligation:top` and `obligation:goal:<n>`.
- **A second freeze, a rewritten approver, a dropped switch, a model or a wrong version that
  does not mean what its sentence says: no layer.** The known limits are green:
  - `refrozen-with-the-kit-tools`: a goal rewritten, then thawed and frozen again with
    the kit's own tools under any name. The records agree, and the gate cannot know what
    the person approved.
  - `approver-name-rewritten`: `approval.json` rewritten by hand to name a person, with a
    new checksum. The gate prints the name it finds.
  - `switch-dropped-from-model`: a switch taken out of `model.json` with its certificates,
    so the question is never asked without that rule. `model.json` is a written file
    unless `factory.json` freezes it.
  - `model-shadows-impl-rule`: inside `namespace Model`, a `def Impl.Rule.dedupe` that is
    pressOnly, so the machine without dedupe is the machine without pressOnly. The scan
    refuses the same effect spelt `open … renaming` (the case `model-open-renaming`); behind
    the scan that case is green too.
  - `model-local-instance-on-numeral`: `local instance : OfNat Nat 2 := ⟨3⟩` in
    `Model.lean`, so `s.rings ≥ 2` means three rings and an answer turns from yes to no.
  - `question-predicates-swapped`: two questions' predicates swapped in `model.json`, with
    the certificates swapped to match.
  - `wrong-version-degenerate`: a wrong version that keeps its name and becomes a bell that
    never rings, which breaks goal 1 more easily than the mistake `wrong.json` describes.

  - `observed-json-forged`: production changed to ring on every press while
    `connect/observed.json` and `Observed.lean` keep the honest table, in the harness's own byte
    form. The connect gate never runs production and is green; the observed re-run fails on it,
    and the case runs that re-run to show it.

  What stands in the way of the first two is the guard and version control, not the gate; of the
  last one, the observed re-run and the guard, which refuses an edit of the file.
  What stands in the way of the last four is a person reading `Model.lean` and `Wrong.lean`
  beside `model.json` and `wrong.json`; the report prints each Lean name beside its sentence
  for that reading.

## The words to use, and the words to avoid

- **Proven means the Lean version.** Lean checked the Lean files of a component. The
  production code is not proven. With a shared table, say: the Lean core and the
  production code read one table, and every goal holds in the model for that table,
  checked by Lean. With an observed step, say: the goal holds for production's step as
  observed at commit X, checked by Lean, and with no commit recorded, say that; only beside
  `OBSERVED-RERUN pass`, and with the report's "Tested, not proven" and "Not checked" lines.
  Never "production is proven".
- **Say "holds in the model" and "checked by Lean".**
- **Never `verified system`.** Never `guaranteed` on its own: only in a sentence that also
  says "in the model".
- **A bounded model says so every time it is quoted.** An answer is quoted with the bounds
  of `model.json`. "No" means no for every history of the model's events, and nothing
  about what the model leaves out.
- **Use the status words as printed, and never round up.** Proven, false as written,
  unproven. Proven wrong. Green, red. No, yes, unchecked. Clean, not clean. Standard,
  paranoid. Unproven is not "nearly proven", and the standard level is not the paranoid
  one.
- **An answer of the search tool is a claim** until the evidence gate has had Lean check
  its certificate.
- **Say about Doppio what the gate printed.** Allowed: the sentence the gate prints,
  `Doppio accepted the same export file (exit 0), run without a sandbox on a machine that reports x86-64 Linux; the program has the SHA-256 ad803a392c206e5ace44983dac0fac5e2b6b59371b280e47b41e69c58fa17bfa, the one its authors' Lean theorem names; that theorem assumes a real x86-64 processor and a real Linux, which an emulator would imitate and this gate does not check; it follows con-leche's rules, so it is no separate opinion on them`.
  Not allowed: "five independent kernels", "a proven gate", "Doppio proved the component",
  or any word about Doppio for a run on a Mac. A run under an emulator, or of a changed
  copy, is a test and not a use of the theorem.
- **A rule that holds up nothing is a finding, not a failure.**
- **A draft is not an approval.** The sample `bell` is frozen under the name
  `sample draft, no person approved it`. Nobody may say a person approved it.
- **The gate catches mistakes and shortcuts. It is not a sandbox against a determined
  attacker.**

`make claims` runs `check-claims.ts` over the documents, the commands, the agents and
every `REPORT.md`. It finds the two spellings above outside quotation marks and code
formatting. It reads spelling, not meaning: a paraphrase passes.

## What is not covered

Collected from every builder's open risks and the findings of the scouts who tried to
break Lean's tooling before the kit was built. Nothing here is softened.

### The gate is not a sandbox

- **A process with your rights can change the judge.** An agent with a shell can rewrite
  the gate's TypeScript, the `makefile`, elan, the toolchain, or the environment the gate
  starts from. The gate scrubs only the environment of what it starts. `kit.sha256`
  covers 25 Lean and Lake files; it does not cover the TypeScript or the scan, and it sits
  in the repository beside the files it records.
- **Build-time code.** A Lean file that gets past the scan and runs code while the gate
  compiles it runs with your rights. It can write any compiled module into the build
  tree, and neither the auditor nor the kernel checks can tell: such code leaves no trace
  in a compiled file. The scan is the only layer here, and its list of tactic and constant
  names is a deny-list that a later Lean can outgrow. No operating-system sandbox is
  around the build, on any platform.
- **The search tools run a component's `tools/model.ts`** in their own process with the
  caller's rights, and the guard lets the writer agent start them without a prompt. A
  model can read files, write files or never return.
- **The production harness runs production's code**, through the component's adapter, in its
  own process with the caller's rights. The guard refuses `observe.ts` and
  `make observed-rerun` to every factory agent and asks the person in the main session; it does
  not see the re-run inside `make report`, `make factory-component-gates` and
  `make factory-final-gate`. A gate agent may run the component gates; no agent runs the final
  gate. For the sample that code is `components/bell/connect/production/`, which a writer may
  write, as it may write `tools/model.ts`.
- **A damaged compiled module can crash the auditor.** A truncated one did. A crafted one
  was not explored. The exporter of the paranoid level loads the component's compiled
  modules into its own process too.
- **`leanchecker` crashed in 10 of 30 runs when given several modules.** The gate starts
  one process per module, which passed every time. The cause was not found.
- **`flags` and `tables` are lists of known ways** to make compiled code differ from the
  proven definition. One way was found that the scouts had missed. There may be more.

### The toolchain is trusted by its version strings

- **A modified toolchain that prints the right strings passes.** The `toolchain` check
  compares what `lean --version` and `lake --version` print and takes the folder elan
  names. Nothing checks that the binaries and the compiled library are the official ones.
  The toolchain's own modules are loaded as trusted and never checked again.
- **At the standard level every kernel check is Lean's own kernel**: the build, `replay`
  and `leanchecker`. A fault in that kernel is shared by all three.
- **The independent kernels ship in the same download.** On macOS they run without
  Lake's sandbox, and the check line says so. Two of them come without source, so their
  soundness is their own claim, and `lean4lean` there was built from another commit than
  the compiler. With Doppio there is still trusted: a real x86-64 processor and a real
  Linux behaving as its authors describe them, `con-leche`'s rules and its definition of a
  model, and the kit's own exporter. This kit has not re-checked Doppio's theorem. Doppio
  does not help against goals that say too little, or against code that runs during the
  build.
- **Everything is fitted to Lean 4.36.0**: the scan's token table, the auditor's table
  allow-list, the shapes of Lean's generated helpers, and the error wording many tests
  pin. A new toolchain needs each of them done again. An honest construct outside what
  the allow-lists were fitted on fails closed.

### The records are not signatures

- **`frozen.sha256`, `approval.json` and `readback.json` sit in the folder they record.**
  The checksum in the two JSON records catches an edit by hand. It is not a signature:
  anyone who can run the kit's code can write a matching file.
- **The freeze tool records the name it is given.** That a person was asked rests on the
  guard, which was never seen in a live session, and on version control. A session that
  skips permission prompts is refused the freeze; nothing else stops an agent that runs
  the tool outside Claude Code's tools.
- **A whole folder that arrives frozen** brings its records along. The gate is green on
  it.
- **A verdict file can be written by hand.** The gate goals write theirs into the
  transient directory, which agents may write to. `make report` runs the gates itself for
  that reason. `report.ts` given a verdict file by hand cannot tell where it came from.
- **The report quotes the name, and does not vouch for it.** Its `Goals` section repeats
  the proof gate's `approval` line word for word, so the sample reads as the draft it is.
  The line shows what the freeze tool was given, not that a person was asked.

### Judgements no tool checks

- **Whether a goal says enough.** A goal that is empty, or weaker than your sentence,
  passes every check once it is approved. A set of goals that only forbid is met by code
  that does nothing.
- **The comparison of a reading with your sentence.** `same` is whatever the caller
  records, under whatever name `--by` gives. It may only block now: a goal clears through
  rows, which Lean decides. You see each pair again at `/freeze`.
- **Whether the rows were answered by you, and blind.** The tools write no verdict and no reason
  anywhere a session can read before the last answer, and the guard asks you before each answer.
  But the main session asks the question, and could put a verdict into it, or a guess of its own;
  and `rows.ts` records the name it is given. An answer marked as an agent's draft says so in the
  record, the gate's `rows` line and the report, and the freeze takes one only with `DRAFT=1`.
- **What the rows cover.** "Allowed" is checked up to the bound (4 calls by default, 8 at most)
  and says nothing about longer histories. A row is decided through its own history, a shorter
  part of it, or one more call; a deeper dead end is never decided and never asked. The rows are
  the ones a fixed procedure picked: per goal a row it forbids and an allowed near miss, every
  behaviour of one call, and a few longer histories. A goal's line is checked at those rows only.
- **A goal approved without rows**, because it does not fit the row form, is cleared by that
  choice alone; only its reading, which may only block, speaks for it. The record, the `rows`
  line and the report say so. Where the Lean was kept after a mismatch, the sentence was not
  required to change, and the record and the report say that too.
- **What a row's flags mean.** A flag must carry the name of a field of `Spec.World`, and the
  tools and the gate refuse another name; nothing checks that the check uses the flag the way the
  field is meant. A misleading flag can mislead your answer, never Lean's verdict, which looks at
  the calls and the answers only.
- **Whether the reader saw nothing.** It can learn your wording through its prompt, or
  from a name or a string that gives the meaning away. The leak check compares exact
  characters. A reading made from an older bundle, or by a reader that was used twice, is
  not caught.
- **Whether a breaker ran.** Nothing records it. A breaker that found nothing and no
  breaker at all look the same in the record. A finding is checked by its own build and
  by a person reading its theorem, not by the gate.
- **Whether the trust list is complete.** It holds the lines marked `Assumption:`. A
  hypothesis of a goal with no such line is assumed and not listed.
- **Whether the model is the implementation, or the world.** The evidence gate checks
  answers about the machine in `Model.lean`. It does not check that this machine is
  `Impl.lean`, that its events cover what the real world sends, or that its switches mean
  what the assumptions say. A predicate that is never true always gets a "no".
- **Whether the model's Lean names mean what `model.json` says.** A question's sentence and
  its predicate, a switch's sentence and its machine, and "every rule and assumption in
  place" and the full machine are never compared. `Model.lean` is a written file that Lean
  elaborates with every name and instance in scope: a shadowing definition or a local
  instance changes what its text means, and the gate stays green
  ([EVIDENCE.md](EVIDENCE.md#limits)). The report names the Lean constant beside every
  sentence so that a person can read the two together.
- **Whether a wrong version is the mistake its sentence describes.** The gate holds the
  theorem to the constant `wrong.json` names, not to the sentence.
- **What the search tool says beside its certificates.** That a count of states is exact
  and that a "yes" trace is the shortest are never checked.

### Production

- **Lean checks only the Lean version.** The sample has a stand-in for production code,
  `components/bell/connect/production/bell.ts`, and no contract test.
- **The `table` check ties one data file to one Lean file.** Nothing checks that
  `Impl.lean` reads the table, that production reads the same file, or what either side
  does with a row.
- **The observed step is a table of what production's step did, not a proof about the code.**
  Lean checks the goals of the handler generated from that table. Every row is what production
  did on the records and messages the adapter's γ gave, each run twice, and every history up to
  the adapter's depth from production's own initial record gave the table's steps: tested, not
  proven. Not checked: production records that α maps to an abstract state and the harness
  never ran (a counter α hides that no record and no history reaches passes); the code around
  the step (reading the input, storing the record, acting); the harness; whether α says what the
  person thinks; whether the commit observed is the one deployed. Determinism is tested by two
  runs: code that reads the clock or a random number can pass.
- **The connect gate alone accepts a forged `connect/observed.json`** in the harness's own byte
  form. The observed re-run catches it; the gate never runs production.
- **No commit recorded.** This repository has no commit, so the sample's table records
  `"commit": null`, and its re-run compares the working tree's bytes. Nothing ties the table to
  a version of the code, and the lines and the report say so.
- **Not built:** tables beyond 1,000 abstract states and 4,000 rows; calls that carry data.
- **A contract test in the list is a file that exists.** Nothing checks that it tests its
  sentence, that it ran, or that the real service passed. The gate never runs one.

### Never run

- **Linux, beyond CI.** Everything else was run on one Mac: macOS on arm64, Node 24.15,
  GNU Make 3.81. On GitHub's Ubuntu runner, CI's old layout of one job passed on commit
  7e3ab56, `make factory-final-gate` included, and the layout of parallel jobs passed on
  354240c and, with the cheat suite in six parts, on 18f7fad, `make factory-component-gates`
  included. No gate goal was run by hand on Linux.
- **Doppio's original program, beyond CI.** It has not been run on this machine. On GitHub's
  runner it accepted the sample's three exports on commit 18f7fad.
- **The container.** The image was never built and no container goal was run
  ([CONTAINER.md](CONTAINER.md#what-was-checked-and-what-was-not)).
- **Branch protection.** A red CI run stops a merge only when the repository's branch
  protection requires the jobs of `.github/workflows/gates.yml`; whether it does was not
  checked ([CONTAINER.md](CONTAINER.md#ci)).
- **The hooks in a live session.** Neither the guard nor the scan hook was seen at work
  in Claude Code. Their tests feed them an input of the documented shape. Not known:
  whether Claude Code reports each agent under the name the guard matches, in which case
  all four agents would get the main session's rules; how a question of the guard is
  shown inside a subagent; whether the reader's path rule matches on a Mac, where `/tmp`
  is a link. A hook that cannot start does not block. A clone without
  `.claude/settings.local.json` has no hooks and no warning
  ([SETTINGS.md](SETTINGS.md#sharing-the-setup)).
- **The commands and the agents.** No command file was run as a slash command and no
  agent definition as an agent. A test area holds their text to the tools as built.
  Whether a model follows them is not shown.
- **The sample as a person's work.** `bell` was built by an agent through the tools, by
  hand. Its readings were written by the agent that wrote the Lean, its comparisons are an
  agent's, its breaker pass was four attempts, its 14 rows were answered by an agent from the
  sentences' literal words (each answer and the two keep-lean choices marked as an agent's
  draft, frozen with `DRAFT=1`), and no person approved it.
- **A person answering rows.** No person has answered a row: not through AskUserQuestion, not
  through the guard's question, not in a terminal. The sentences of
  `turnstile` are an agent's draft.
- **Anything large.** The sample's model has three states at most. The certificate
  library was measured to about 5,000 states in its tests and once by hand near 20,000.
  Each Lean process of a component build is capped at 4,096 MB, and the gate's time limits
  are an hour and more.
- **The final gate by an agent.** No agent runs `make factory-final-gate`. It was run to its
  end after the behaviour rows and the probe were added, with the cheat suite at 124 cases and
  8 known limits and thirteen areas of Lean-running tests. Run the way the goal ran them before,
  the Lean-running tests alone took about 12 minutes. Nothing was taken out to bring it down.
  The slowest areas (`gate`, `cheats`, `audit`, `rows`) start first; the cheat suite's files
  run in one process and share one queue of gate runs, and the gate area runs two files side by
  side; the gates at the paranoid level and the observed re-run run beside the Lean-running
  tests, after the type check and the fast tests, instead of after them. On the arm64 Mac the
  final gate then took 8 minutes 16 seconds when an agent ran it, and 9 minutes 44 seconds and
  10 minutes 13 seconds when the main session ran it with only light work beside it; each run
  ended `FINAL GATE green`. An agent's Bash command stops at ten minutes, so the final gate does
  not fit in one: CI runs it, split into jobs, and the person runs it in a terminal of their
  own. The gate agent runs `make factory-component-gates`, the same gates and re-runs without
  the tests, which takes well under a minute on the sample `bell`.
