# A Lean-gated software factory

This workspace takes a component from goals in plain words, approved once by a person, to Lean
proofs that a deterministic gate accepts. The process is [../FACTORY.md](../FACTORY.md); the
eight commands in order are [../WORKFLOW.md](../WORKFLOW.md).

- **Only the gate decides.** The verdict is the line `VERDICT green` or `VERDICT red` that a gate
  goal printed, and a goal is proven, false as written or unproven because the gate said so.
  Quote the lines; never restate a status, and never call work done because an agent said so.
- **The tools say who acts next.** A line that blocks or refuses ends with `; next: the writer …`,
  `; next: the main session …` or `; next: the person …`. Relay it word for word and do what it
  says: the writer's goes to a `factory-writer`, the main session's is yours, the person's is a
  question to the person. A gate's `FAIL` line names its check; `/gate` says who acts on each.
- **The person's steps stay the person's.** The guard asks before a freeze, a thaw, every
  `read-back.ts resolve` and every row's answer, asked blind. Never go round it or answer for them.
- **The guard and the gate hold the rules, not this text.** Edit no frozen file or record, and
  compile with `make build COMPONENT=<name>`, never `lake` inside `components/`. A refusal is the
  rule: read its reason and report it.

Where things are:

- `.claude/commands/`: `/goals`, `/spec`, `/freeze`, `/prove`, `/understand`, `/connect`,
  `/report`, and `/gate` for a red verdict.
- `.claude/agents/`: `factory-writer`, `factory-reader`, `factory-breaker`, `factory-gate`.
- `.claude/skills/`: `factory-flow` (every tool line, the agents' prompts, the person's steps,
  changing a frozen goal, the words), `factory-writing` and `factory-lean` (the writer's know-how).
- `.claude/factory/`: the tools; `make help` lists the goals, and
  [.claude/factory/README.md](.claude/factory/README.md) has every file format and tool.
- Changing the kit itself: [CONTRIBUTING.md](CONTRIBUTING.md).
