# Lean-gated software factory boilerplate for Claude Code

A starting point for a software factory where Lean is the judge. An LLM writes the Lean
goals, the code, the proofs and the tools. A person approves the goals once, in plain
words. After that no agent can change the goals, and no agent's opinion counts as a pass: a
gate script compiles the work itself, has Lean's kernel check it again, and prints
`VERDICT green` or `VERDICT red`.

The process is described in [FACTORY.md](FACTORY.md): fifteen steps in four phases, who
owns what, and what to trust. This repository is the machinery for that process. It is a
kit, not a product: it ships one small sample component and one component that is not
started.

**Where it was run.** Every tool, the three gates and the tests were run on one machine: macOS
on arm64, Lean 4.36.0, Node 24.15, GNU Make 3.81. Nothing was run on Linux. The container
image was never built and the CI workflow has never run. Neither hook was seen at work in
a live Claude Code session, no command or agent definition was run as a slash command
or as an agent, and no skill was seen loaded. [TRUST.md](TRUST.md) has the full list of
what is not covered.

## What is in this repository?

It is a boilerplate for a new project, and it shows the pieces a Lean-gated factory needs:

1. **The gate**, the one program whose answer counts. It checks the frozen goal files
   against their hashes, compiles the component in an empty tree with the pinned Lean, has
   a stand-alone auditor read the compiled theorems, has Lean's kernel check them again,
   and decides again every row of behaviour the person answered before the freeze. Same files, same verdict. There are three gates: the proof gate, the evidence gate,
   and the connect gate, which proves the goals of production's own step as a harness observed
   it. See [GATE.md](GATE.md).
2. **A probe** that, before proving, tests each goal in compiled Lean on the implementation,
   on it with each rule removed and on each wrong version, over every history up to a bound,
   and turns each counterexample into a refutation Lean's kernel checks. And **evidence tools**
   for questions people ask about a small state machine, such as "can
   the bell ring twice?". A search tool answers and writes a certificate; Lean checks the
   certificate, so the tool is never trusted. See [EVIDENCE.md](EVIDENCE.md).
3. **A scan for banned constructs** (`sorry`, a new axiom, `native_decide`, the kernel
   switched off, code that runs while a file compiles). It runs in the gate and, as a
   `PostToolUse` hook, after every edit of a component's Lean file. See
   [SCAN-HOOK.md](SCAN-HOOK.md).
4. **A guard**, a `PreToolUse` hook that keeps agents off the frozen goal files and the
   records, gives each agent role its own narrow rules, and asks the person before a
   freeze. It is a seat belt; no verdict rests on it. See [GUARD.md](GUARD.md).
5. **A user flow**: eight commands and four agents that take a component from goals in
   plain words, through a read-back by a reader that never saw those words, rows of
   behaviour the person answers blind and Lean decides, an approval and a freeze, to a
   green gate and a report. A model may propose and may block, never clear: a goal is
   cleared only through the rows. The commands are thin: each step runs a
   tool and takes the next step from the tool's own line, which ends by naming who acts
   next. Know-how sits in three skills loaded on demand. See [WORKFLOW.md](WORKFLOW.md).
6. **The settings** that wire the two hooks and the kit's scratch directory. See
   [SETTINGS.md](SETTINGS.md).
7. **A container and a CI workflow** that are meant to run all of it on Linux. Neither has
   run. See [CONTAINER.md](CONTAINER.md).
8. **A statement of what to trust**: the trusted core file by file, what each layer
   catches, the words to use, and what is not covered. See [TRUST.md](TRUST.md).

The `workspace` directory holds the Claude Code setup, the tooling and two components.
`bell` is the sample: complete, green on the three gates, with a stand-in for production code
whose observed step is tied to the goals, and frozen as a draft that no person approved, its rows
answered by an agent and marked as its draft. `turnstile` holds only two goals and five promises of the outside world, drafted
by an agent as a starting point for a person.

To install the tools and run the sample, start with [GETTING-STARTED.md](GETTING-STARTED.md).

## Layout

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
    │       ├── README.md        file formats, every tool, fault lists (rows.ts and probe.ts among them)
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

## Further reading

- [GETTING-STARTED.md](GETTING-STARTED.md) — start here: the prerequisites, the sample
  through both gates, its report, and a first component of your own.
- [FACTORY.md](FACTORY.md) — the process this kit implements.
- [WORKFLOW.md](WORKFLOW.md) — the commands in order, a component's files, what each
  command asks and writes, who decides what, the three loop-backs, and how to change a
  frozen goal.
- [TRUST.md](TRUST.md) — what a green verdict rests on, the words to use and to avoid,
  and what is not covered.
- [GATE.md](GATE.md) — the three gates and the two levels, every check, the hermetic build,
  the auditor's lines, the verdict file, the observed re-run, and what the gate does not catch.
- [EVIDENCE.md](EVIDENCE.md) — the model type, the search, the certificate shapes, the map
  of what holds up each answer, and the limits.
- [SCAN-HOOK.md](SCAN-HOOK.md) — the banned constructs by file class, what the scan cannot
  see, and how to add a rule.
- [GUARD.md](GUARD.md) — how the guard decides, the roles, the rules as built, diagnosing a
  decision, and what the guard does not stop.
- [SETTINGS.md](SETTINGS.md) — the hooks, environment and permissions in
  `workspace/.claude/settings.local.json`, and when they load.
- [CONTAINER.md](CONTAINER.md) — the container image, the root goals, CI, and what was
  checked without Docker.
- [workspace/CLAUDE.md](workspace/CLAUDE.md) — what every Claude Code session in the
  workspace reads: only the gate decides, the tools say who acts next, where things are.
- [workspace/CONTRIBUTING.md](workspace/CONTRIBUTING.md) — for people who change the kit:
  the layout, the make goals, the conventions of the tooling, and how the tests hold the
  agents, commands and skills to the tools.
- [workspace/.claude/skills/factory-flow/SKILL.md](workspace/.claude/skills/factory-flow/SKILL.md)
  — the main session's reference: every tool line, the agents' prompts, the person's steps.
- [workspace/.claude/factory/README.md](workspace/.claude/factory/README.md) — the file
  formats, every tool with its usage line and exit codes, and the fault lists.

The structure of this repository follows
[gojko/lights-on-software-factory](https://github.com/gojko/lights-on-software-factory).
