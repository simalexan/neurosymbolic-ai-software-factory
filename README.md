# Neurosymbolic AI software factory

**A software factory where Lean is the judge.** Language models do the writing: the goals
in Lean, the code, the proofs. They never decide whether the work passes. You approve the
goals once, in plain words. After that a gate program compiles the work itself, has Lean's
kernel check every proof, and prints `VERDICT green` or `VERDICT red`. No model's opinion
counts as a pass.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/how-it-works-dark.svg">
  <img alt="Three lanes: you, the agents and Lean. You write goals in plain words; an agent writes them in Lean; a fresh reader reads them back; Lean decides rows of behaviour that you answer blind, and the two must agree; you approve and the goals freeze; agents write code and proofs; the gate builds, audits and checks again. Red goes back to the agents. A green verdict says, in the model: every goal proved as approved, only three standard axioms, checked again by Lean's kernel, rows decided as you answered." src="docs/how-it-works-light.svg">
</picture>

## How it works

The neural part proposes. The symbolic part decides.

1. **You write the goals in plain words.** A few sentences in `goals.md` about what must
   always or never happen, and in `world.md` what you assume about the world outside.
2. **An agent writes them in Lean.** `Spec.lean` states each goal as a theorem to prove.
3. **A fresh reader reads the Lean back.** It never saw your sentences. You compare its
   reading with what you meant. An agent may block here; it never clears a goal.
4. **Lean decides rows of behaviour, and you answer them blind.** A row is a short history
   of calls, such as "a press, another press, and the bell rings both times". You mark each
   row allowed or forbidden before you see what Lean decides. A goal clears only when Lean
   decides every row the way you did, or when you approve it yourself because it does not
   fit the row form.
5. **You approve, and the goals freeze.** Their hashes go into a record. The guard stops
   agents from editing a frozen file, and the gate turns red if one changes anyway.
6. **Agents write the code and the proofs.** First a probe tests each goal on the compiled
   code, on every wrong version and with every rule taken out, over every history up to a
   bound. Each counterexample becomes a refutation that Lean's kernel checks.
7. **The gate decides.** It builds the component from nothing with the pinned Lean. A
   stand-alone auditor compares every compiled theorem with the approved statement and its
   axioms, Lean's kernel checks every proof a second time, and your rows are decided again.
   Red goes back to the agents.

There are three gates. The **proof gate** checks the goals. The **evidence gate** checks
answers to questions such as "can the bell ring twice?": a search tool answers and writes a
certificate, and Lean checks the certificate, so the tool is never trusted. The **connect
gate** proves the goals of production's own step, as a harness observed it.

## What a green verdict guarantees, in the model

`VERDICT green` from the proof gate says this about the files the gate read:

- the goal files are the ones you approved, by their hashes;
- the gate compiled the component itself, in an empty folder, with the pinned Lean;
- every goal is a theorem with exactly the statement you approved, resting only on Lean's
  three standard axioms (`propext`, `Classical.choice`, `Quot.sound`), and Lean's kernel
  accepted it a second time;
- every wrong version is proven to break its goal;
- every row you answered is decided by Lean again, as you answered it ("allowed" holds up
  to the bound the rows were generated with).

At the paranoid level (`PARANOID=1`) four independent kernels check the proofs as well.

## What it does not guarantee

- **The production code is not proven.** The proofs are about the Lean files. The connect
  gate ties production's step to the goals only for the steps a harness observed, and only
  once the observed re-run has passed.
- **The goals can still say less than you meant.** The read-back and the rows narrow that
  gap. Lean checks proofs of the statements, not whether the statements say enough.
- **Every assumption about the outside world is taken as given.** Each `Assumption:` line
  in `Spec.lean` needs a contract test against the real service.
- **The toolchain is trusted by its version strings.** Nothing checks the Lean binaries.
- **The gate is not a sandbox.** It catches mistakes and shortcuts, not a determined
  attacker.

[TRUST.md](TRUST.md) has the full list, the trusted core file by file, and the words to use
when you report a result.

## Where it has run

Everything was built and run on one machine: macOS on arm64, Lean 4.36.0, Node 24.15, GNU
Make 3.81. The CI workflow has run once, on GitHub's Ubuntu runner: it installed the pinned
Lean and passed the toolchain check, the sandbox probe and the claims check, then 3 of the
1,100 fast tests failed, so the Lean tests and the final gate have not yet run on Linux. The
container image was never built. Neither hook was seen at work in a live Claude Code
session, no command or agent definition was run as a slash command or as an agent, and no
skill was seen loaded.

## Try it

You need elan with the toolchain `leanprover/lean4:v4.36.0`, Node 24 and make, and Claude
Code to build a component of your own. Every command runs in `workspace/`:

```sh
cd workspace
make init                                # the tooling's dependencies
make test                                # the fast tests
make factory-proof-gate COMPONENT=bell   # the sample through the proof gate
make report COMPONENT=bell               # the sample's report
```

The sample `bell` is frozen as a draft that no person approved; its rows were answered by
an agent and are marked as its draft. `turnstile` is not started: two goals and five
promises of the outside world, waiting for a person.

[GETTING-STARTED.md](GETTING-STARTED.md) goes from there to a component of your own, built
in Claude Code with eight commands: `/goals`, `/spec`, `/freeze`, `/prove`, `/understand`,
`/connect`, `/report` and `/gate`.

## Documents

| Read | For |
| :-- | :-- |
| [GETTING-STARTED.md](GETTING-STARTED.md) | the prerequisites, the sample through the gates, a first component |
| [FACTORY.md](FACTORY.md) | the process: fifteen steps in four phases, who owns what |
| [WORKFLOW.md](WORKFLOW.md) | the commands in order, who decides what, the loop-backs |
| [TRUST.md](TRUST.md) | what a green verdict rests on, the words to use, what is not covered |
| [GATE.md](GATE.md) | the three gates, every check, the build, the auditor, the kernels |
| [EVIDENCE.md](EVIDENCE.md) | the model, the search tool, the certificates and their limits |
| [SCAN-HOOK.md](SCAN-HOOK.md) | the banned constructs (`sorry`, a new axiom, `native_decide`, ...) |
| [GUARD.md](GUARD.md) | the hook that keeps agents off frozen files and records |
| [SETTINGS.md](SETTINGS.md) | what `workspace/.claude/settings.local.json` wires up |
| [CONTAINER.md](CONTAINER.md) | the container image, the root goals and CI |
| [workspace/CONTRIBUTING.md](workspace/CONTRIBUTING.md) | for people who change the kit itself |
| [workspace/.claude/factory/README.md](workspace/.claude/factory/README.md) | every tool, file format and exit code |

<details>
<summary>Layout</summary>

```
.
├── README.md                    this file
├── GETTING-STARTED.md           first setup, the sample, a first component
├── FACTORY.md                   the process: fifteen steps, who owns what
├── WORKFLOW.md                  the user flow, from goals to a green gate and a report
├── TRUST.md                     the trusted core, the layers, the words, what is not covered
├── GATE.md                      the gate: its checks, its build, the auditor, the kernels
├── EVIDENCE.md                  the model, the search tool and the certificates
├── SCAN-HOOK.md                 the scan, its hook and the banned constructs
├── GUARD.md                     the guard hook: roles and rules
├── SETTINGS.md                  what settings.local.json wires up
├── CONTAINER.md                 the container image, the root goals and CI
├── makefile                     container goals: docker-image, init, claude, shell, test, ...
├── docs/                        the diagram above and how-it-works.mjs, which draws it
├── vm/Dockerfile                the container image (Debian, Node 24, elan, bubblewrap)
├── .github/workflows/gates.yml  CI: the tests and the final gate
├── .gitattributes               no line-end conversion: the gate hashes raw bytes
├── .gitignore
└── workspace/                   the project; start Claude Code here
    ├── CLAUDE.md                what every session reads: under 30 lines
    ├── CONTRIBUTING.md          for people who change the kit: layout, make goals, tests
    ├── makefile                 the workspace's goals; `make help` lists them
    ├── lean-toolchain           the Lean pin: leanprover/lean4:v4.36.0
    ├── package.json             two development dependencies, for the type check only
    ├── package-lock.json
    ├── tsconfig.json
    ├── .gitignore
    ├── .claude/
    │   ├── settings.local.json  hooks, environment, permissions
    │   ├── agents/              factory-writer, factory-reader, factory-breaker, factory-gate
    │   ├── commands/            goals, spec, freeze, prove, understand, connect, report, gate
    │   ├── skills/              factory-flow, factory-writing, factory-lean: loaded on demand
    │   └── factory/             the tooling
    │       ├── README.md        file formats, every tool, fault lists
    │       ├── package.json     {"type": "module"} for the tooling
    │       ├── kit.sha256       the record of the kit's own Lean files
    │       ├── bin/             one .ts file per command-line tool or hook
    │       ├── src/             tooling source, one folder per area
    │       ├── tests/           fast tests; tests/lean/ holds the tests that run Lean
    │       ├── lean/            Lake package `factory`: the certificate library and the rows' lemmas
    │       ├── audit/           Lake package `auditor`: the stand-alone auditor
    │       └── templates/component/  one placeholder component for a writer to read
    └── components/
        ├── bell/                the sample: frozen as a draft, green on the three gates;
        │                        connect/production/ holds its stand-in for production code
        └── turnstile/           not started: goals.md and world.md only
```

</details>

The diagram is drawn by `node docs/how-it-works.mjs`, in one file per GitHub theme. The
structure of this repository follows
[gojko/lights-on-software-factory](https://github.com/gojko/lights-on-software-factory).
