# The guard

The guard is a Claude Code `PreToolUse` hook. Before a call of `Edit`, `MultiEdit`, `Write`,
`NotebookEdit`, `Read`, `Grep`, `Glob` or `Bash` runs, it allows the call, asks you about
it, denies it with a reason that goes back to Claude, or says nothing and leaves the call
to Claude Code's own permission rules. Different rules bind the main session and each of
the factory's four agent roles.

**It is a seat belt for mistakes and shortcuts.** It sees only the tool calls Claude Code
sends it, and of a shell command only the text. A verdict never rests on it: the gate's
hash check sees a changed goal however the change was made ([GATE.md](GATE.md)).

All paths below are relative to `workspace/`, the directory you start Claude Code in. The
hook is wired in `.claude/settings.local.json` (see [SETTINGS.md](SETTINGS.md)):

```
PreToolUse, matcher Edit|MultiEdit|Write|NotebookEdit|Read|Grep|Glob|Bash:
node "$CLAUDE_PROJECT_DIR"/.claude/factory/bin/guard.ts
```

The engine is in `.claude/factory/src/guard/`, the rule list in
`.claude/factory/src/guard/rules.ts`, the single rules in `.claude/factory/src/guard/rules/`
and the shell reader in `.claude/factory/src/guard/shell/`. Tests are in
`.claude/factory/tests/guard/`.

**Neither this hook nor the scan hook was seen at work in a live Claude Code session.**
Every test feeds the hook an input of the documented shape through a child process. What
is said below about how Claude Code treats an answer comes from its hook documentation as
the code's comments record it.

## How a decision is made

The hook reads five fields of its input: `tool_name`, `tool_input`, `cwd`,
`permission_mode` and `agent_type`. It then asks the ordered list in `rules.ts`, one rule
after the other. **The first rule that answers decides.** There is one decision per call:

- a rule answers **deny** → the call is refused, and the reason goes to Claude;
- a rule answers **ask** → Claude Code asks you, and shows you the reason;
- a rule answers **allow** → the call runs with no prompt;
- no rule answers → **no decision**: Claude Code's normal permission prompt and settings
  apply.

Before a call meets the rules:

- **A path is read in every way it can be read.** With `..` folded as text, with every
  symlink resolved, and as the kernel walks it, where `link/..` is the parent of what the
  link points at. Letter case and Unicode composition are ignored, as a Mac ignores them.
  So `components/bell/../bell/spec.lean`, a symlink to it and a hard link to it are all the
  frozen `Spec.lean`.
- **A shell command is read into the programs it starts.** Assignments, control words and
  the wrappers `env`, `command`, `nohup`, `nice`, `time`, `timeout`, `stdbuf`, `exec`,
  `sudo` and `xargs` are taken off, and `sh -c '…'` is opened, so
  `timeout 60 rm components/bell/goals.md` is judged as `rm components/bell/goals.md`.
- **The paths a command writes are collected**: redirections, `tee`, `sed -i`, `perl -i`,
  `mv`, `cp`, `ln`, `install`, `rsync`, `rm`, `unlink`, `rmdir`, `shred`, `truncate`,
  `dd of=`, `find -delete`, `patch`, `tar -x`, `unzip`, and the git commands that rewrite
  the working tree, such as `checkout`, `restore`, `reset`, `stash` and `clean`. A `cd`
  inside the command is followed.

How far each kind of rule can be relied on:

| Kind of rule | Reliability |
| :-- | :-- |
| over `Edit`, `Write`, `Read`, `Grep`, `Glob` | exact for the input Claude Code reports: they read the structured input, never shell text |
| over `Bash` | best effort: they read the text of a command and know nothing of what a program it starts goes on to do |
| none | not seen at all: tools the hook is not wired to, MCP tools among them, and any change made outside Claude Code |

What the shell reader cannot follow it does not guess at. For a factory agent such a
command is denied with the reason; for the main session the guard says nothing:

```
cannot read  `eval` runs text the guard cannot see
decided by   agent-unreadable-command (rule 20 of 23)
decision     deny
reason       Send a command the guard can read: `eval` runs text the guard cannot see. Write plain commands joined with `&&`, with every path written out in full.
```

Unreadable in this sense: a backtick substitution, process substitution `<(…)`, `eval`,
`source`, a shell fed from stdin, a command name or a write target the shell computes, a
relative write after a `cd` to a computed folder, `case`, a function definition, and
`xargs` feeding a program that writes.

## Roles

The hook takes the role from `agent_type`:

| `agent_type` | Role | In short |
| :-- | :-- | :-- |
| absent | main session | asked before a freeze, a resolution, an answer to a row of behaviour, the production harness, and a shell command that names a frozen file, a record or a file of the observed step that one tool writes; runs `rows.ts generate`, `ask` and `check` with no prompt |
| `factory-reader` | reader | reads only inside `<transient>/readback/`; runs nothing, writes nothing |
| `factory-gate` | gate agent | runs only the four gate goals (the three gates of one component, and the component gates of every frozen one), from the workspace root; never the final gate; writes nothing |
| `factory-breaker` | breaker | writes only inside `<transient>/breaker/` |
| `factory-writer` | writer | runs its own goals and eight of the kit's tools with no prompt |
| any other name that starts with `factory-` | a factory agent | every rule that binds all factory agents |
| any other name | not a factory agent | the rules of the main session |

Every factory agent, whatever its role:

- writes nothing in the workspace outside `components/`, nothing under
  `<transient>/readback/` and nothing under a folder named `.claude`, by a file tool or by
  the shell. The gate goals run through the workspace's `makefile`; an agent that could
  write it could print a verdict of its own;
- does not run the freeze, `make kit-freeze`, or `read-back.ts record`, `resolve`,
  `breaker` or `save`;
- does not run `rows.ts` at all: the rows are asked, answered and checked by the main session
  with the person, and an agent that answered a row would be clearing its own goal;
- does not run the production harness, `observe.ts` or `make observed-rerun`, which runs
  production's own code;
- is never asked by the guard: where the main session is asked, an agent is denied. A call
  that no rule answers still goes to Claude Code's own permission rules.

`<transient>` is `/tmp/lean-factory` unless `FACTORY_TRANSIENT_DIR` names another absolute
path. The roles match the four agent definitions in `.claude/agents/`.

## The rules, as built

In order. The id is what a denial names: `factory-guard <id>: <reason>`.

| # | Id | Binds | Tools | Decision | What |
| --: | :-- | :-- | :-- | :-- | :-- |
| 1 | `reader-runs-nothing` | `factory-reader` | Bash, write tools | deny | every Bash, Edit and Write |
| 2 | `reader-reads-the-bundle` | `factory-reader` | Read, Grep, Glob | allow or deny | allowed when every reading of the path lies inside `<transient>/readback/`; denied everywhere else, and for a pattern that can leave the folder |
| 3 | `gate-writes-nothing` | `factory-gate` | write tools | deny | every Edit and Write |
| 4 | `gate-runs-gate-goals` | `factory-gate` | Bash | allow or deny | allowed when the whole command is `make factory-proof-gate COMPONENT=<name>`, `make factory-evidence-gate COMPONENT=<name>`, `make factory-connect-gate COMPONENT=<name>` (each may add `PARANOID=1`) or `make factory-component-gates`, run from the workspace root; everything else denied, `make factory-final-gate` among it: the final gate takes about ten minutes, and an agent's Bash command stops at ten |
| 5 | `frozen-file` | everyone | write tools | deny | a file listed in a component's `frozen.sha256`; also `Spec.lean`, `factory.json`, `goals.md` and `world.md` of any component that has a `frozen.sha256` |
| 6 | `record-file` | everyone | write tools | deny | `frozen.sha256`, `approval.json`, `readback.json` and `rows.json` anywhere under `components/`, existing or not; the lock `.readback.lock` and the drafts `.<name>.draft` of the tools that write them |
| 7 | `output-file` | everyone | write tools | deny | `connect/observed.json`, which only `observe.ts` writes, and `Observed.lean`, which only `connect.ts observed` writes, of every component folder, existing or not |
| 8 | `agent-kit-files` | every factory agent | write tools | deny | a path in the workspace outside `components/` and outside the transient directory; under `<transient>/readback/`; under any folder named `.claude` |
| 9 | `breaker-writes-scratch` | `factory-breaker` | write tools | allow or deny | allowed inside `<transient>/breaker/`, denied everywhere else |
| 10 | `agent-unreadable-call` | every factory agent | write tools | deny | a call whose input names no file |
| 11 | `agent-freeze` | every factory agent | Bash | deny | `make freeze`, `freeze.ts`, `make kit-freeze`, `kit-freeze.ts` without `--check`; an unreadable command that mentions `freeze` |
| 12 | `agent-runs-production` | every factory agent | Bash | deny | `observe.ts`, started directly or through `node`, and `make observed-rerun`; an unreadable command that mentions either |
| 13 | `person-confirms-freeze` | main session | Bash | ask | `make freeze` and `freeze.ts` on this workspace's components |
| 14 | `person-confirms-resolve` | main session | Bash | ask | `read-back.ts resolve` on this workspace's components |
| 15 | `person-confirms-rows` | main session | Bash | ask | `rows.ts answer`, `add` and `resolve` on this workspace's components; an unreadable command that mentions `rows.ts` and one of the three |
| 16 | `person-confirms-production` | main session | Bash | ask | `observe.ts` and `make observed-rerun`, on any folder; an unreadable command that mentions either |
| 17 | `agent-records-nothing` | every factory agent | Bash | deny | `read-back.ts record`, `resolve`, `breaker` and `save` |
| 18 | `agent-runs-no-rows` | every factory agent | Bash | deny | `rows.ts`, every subcommand; an unreadable command that mentions it |
| 19 | `shell-writes-frozen` | everyone | Bash | deny for a factory agent, ask for the main session | a command that writes to a frozen file, a record, or `connect/observed.json` or `Observed.lean`. For a factory agent also a git command that names no path, where a repository around it holds frozen files |
| 20 | `agent-unreadable-command` | every factory agent | Bash | deny | a command the shell reader cannot read |
| 21 | `agent-shell-writes-kit` | every factory agent | Bash | deny | a command that writes onto the ground of rule 8 |
| 22 | `session-runs-rows` | main session | Bash | allow | `rows.ts generate`, `ask` and `check` in their plain form; see below |
| 23 | `writer-runs-kit-tools` | `factory-writer` | Bash | allow | see below |

"Write tools" are `Edit`, `MultiEdit`, `Write` and `NotebookEdit`.

Rule 23 answers `allow` only when the whole command is one program with plain words,
started in the workspace root:

```
make build|evidence|check-spec COMPONENT=<name>
make factory-proof-gate|factory-evidence-gate|factory-connect-gate COMPONENT=<name> [PARANOID=1]
node .claude/factory/bin/<ask|evidence|scan|check-spec|lakefile|connect|trust-list|probe>.ts <words>
```

No quote, variable, pipe, redirection or second command fits a plain word, so nothing rides
along; `node .claude/factory/bin/ask.ts bell --question Q1 | head` gets no decision. A
`--components-dir` may only name, in full, a folder inside the transient directory that is
not the reader's. It is the last rule, so every rule that can refuse a command was asked
first. What it gives up: `ask.ts` and `evidence.ts` load the component's `tools/model.ts`,
which the writer wrote, so the writer's own TypeScript runs without a prompt. `probe.ts` runs the
writer's own compiled Lean (`Impl`, `Check`, `Wrong`) in a scratch tree after the scan, as
`make build` compiles it, and writes nothing in the component. `connect.ts` covers
`connect.ts observed`, which generates `Observed.lean` and runs nothing; the connect gate runs no
production code either.

**The rows.** `rows.json` is a record: only `rows.ts` and the freeze write it, and rules 6 and 19
hold it like the other three. Of `rows.ts`, `answer`, `add` and `resolve` record the person's own
word, an answer given blind, a row of their own, a choice after Lean's verdict, or a goal approved
without rows: rule 15 asks the person in the main session and rule 18 refuses all of `rows.ts` to
every agent. `generate`, `ask` and `check` record no answer and show no verdict before every row is
answered; rule 22 lets the main session run them with no prompt, only as

```
node .claude/factory/bin/rows.ts generate|ask|check <component> [--bound <n>] [--per-goal <k>] [--keep]
```

from the workspace root, with no `--components-dir`. What keeps a row blind is not this guard:
the tools write no verdict and no reason anywhere before the last answer (see [GATE.md](GATE.md)).

**Why the harness is not on that list.** `observe.ts` runs production's code, through the
adapter: code the writer did not write and that the person is answerable for, in the
caller's process and with the caller's rights, and its output is the table every connect
verdict is about. The rule is stricter than the one for `tools/model.ts`: rule 12 refuses it to
every factory agent, and rule 15 asks the person in the main session, with no exception for a
folder elsewhere, because the code runs wherever the folder is.

Three notes on the rules for the main session:

- **Under `bypassPermissions` an ask becomes a deny.** In that mode Claude Code skips
  permission prompts, so nobody would be asked. The reason tells Claude to have the person
  run the step in a terminal of their own.
- **Work on a folder elsewhere is not asked.** `freeze.ts`, `read-back.ts resolve` and the
  person's `rows.ts` steps with `--components-dir <absolute path>` to a folder that neither
  holds nor lies in this workspace's `components/` pass with no decision. That is how the kit's tests and a
  component built in a temporary folder get by. A factory agent is denied regardless.
- **`make kit-freeze` is not asked in the main session.** Only factory agents are refused it.

`make` is not opened: the hook sees the command Claude sends, not what a recipe runs.

## Diagnosing a decision

Run the trace from `workspace/`:

```sh
node .claude/factory/bin/debug-guard.ts --tool Edit components/bell/Spec.lean
node .claude/factory/bin/debug-guard.ts --agent factory-writer --tool Bash make factory-proof-gate COMPONENT=bell
node .claude/factory/bin/debug-guard.ts --mode bypassPermissions --tool Bash make freeze COMPONENT=bell APPROVED_BY=x
```

Usage: `debug-guard.ts [--agent <role>] [--mode <permission mode>] [--cwd <dir>] [--workspace <dir>] --tool <Tool> <path or command>`.
Options come first; everything after is the path, or for `Bash` the command. For `Grep`
and `Glob` the path is the folder searched. Exit 0 when the trace was printed, 2 on a usage
error.

The first command prints:

```
tool         Edit
who          the main session
mode         default
passed over  reader-runs-nothing, reader-reads-the-bundle, gate-writes-nothing, gate-runs-gate-goals
decided by   frozen-file (rule 5 of 23)
the rule     everyone: Edit and Write to a file listed in a component's frozen.sha256 are denied
decision     deny
reason       Do not change `components/bell/Spec.lean`: it is frozen, and a changed goal goes back to the person. Report the change you need and stop on it; the gate's hash check, not this guard, is what a verdict rests on.
note         The guard is a seat belt for mistakes and shortcuts. A verdict rests on the gate's hash check, not on this answer.
```

For a shell command the trace also shows how the guard read it: a `runs` line per program,
a `writes` line per path, and `cannot read` or `cannot tell` when it could not. When no
rule answers, it says `decided by   no rule`.

The trace runs the same rules on the same files as the hook. It does not show whether the
hook is loaded in your session.

## The fail-closed behaviour

What the guard does when it cannot do its work:

| Situation | Answer | Why |
| :-- | :-- | :-- |
| the hook input is not JSON, not an object, or names no tool | exit 2 with the reason on stderr, which blocks the call | the guard cannot tell who is calling, so it cannot rule out a factory agent |
| wrong arguments to `guard.ts` | exit 2 | the same |
| a tool the guard has no rule for | exit 0, nothing printed | it says nothing about that call |
| a rule throws, and the caller is a factory agent | deny, under the id `guard-failed` | an agent must not get past a rule because the rule broke |
| a rule throws, and the caller is the main session or an agent that is not the factory's | exit 1 with a line on stderr; Claude Code shows a hook error and the call goes on | a fault in the guard must not lock the person out |
| a shell command the reader cannot read | deny for a factory agent; no decision for the main session | what the guard cannot read it does not let an agent do |
| an Edit or Write that names no file | deny for a factory agent | the same |
| a damaged `frozen.sha256` | the files stay protected: the four required files, and every line that still reads as a hash and a path | breaking the record is not a way around the guard |

One case fails open, and it cannot be otherwise from inside the hook: **a hook that cannot
start.** By the hook protocol as `.claude/factory/src/guard/hook.ts` records it, an exit
code other than 0 and 2 is shown as a hook error and the call goes on. A `node` that is
missing, or that cannot run a `.ts` file, ends that way on every tool call. The seat belt
is then off, with a notice. The settings do not turn that into a refusal. This was read,
not observed.

## Configuring

- **Rule order.** `rules.ts` holds one ordered `RULES` array. The first answer wins, so the
  two roles that live on a whitelist come first, the rules for everyone before a role's own
  allowance, the rules that name a reason before the refusal of an unreadable command, and
  the writer's allowance last. `.claude/factory/tests/guard/reasons.test.ts` pins the ids,
  the order and these invariants.
- **The transient directory.** The guard reads it through
  `.claude/factory/src/util/transient-dir.ts`, the one module every tool uses:
  `FACTORY_TRANSIENT_DIR` when it is an absolute path, otherwise `/tmp/lean-factory`. The
  reader's folder is `<transient>/readback/` and the breaker's `<transient>/breaker/`.
  **Three places in `.claude/settings.local.json` name it and must agree**: `env`,
  `permissions.additionalDirectories` and the two `permissions.allow` entries.
  `.claude/factory/tests/guard/settings.test.ts` fails when they do not.
  [SETTINGS.md](SETTINGS.md) says what else to change when it moves. Do not put it under a
  folder named `.claude`: factory agents could then write none of their scratch files.
- **The writer's allowance.** The goals and tools are the three sets `COMPONENT_GOALS`,
  `GATE_GOALS` and `TOOLS` in `.claude/factory/src/guard/rules/writer-runs-kit-tools.ts`.
- **The rows.** The person's subcommands and the main session's are the sets `ROWS_PERSON` and
  `ROWS_SESSION` in `.claude/factory/src/guard/shell/runs.ts`.
- **The goal names.** The guard matches `build`, `evidence`, `check-spec`, `freeze`,
  `kit-freeze`, `factory-proof-gate`, `factory-evidence-gate`, `factory-connect-gate`,
  `observed-rerun` and `factory-component-gates` letter for letter. Rename a goal in the `makefile`
  and the rule stops matching.
- **The workspace.** The guard guards the workspace its own file sits in. The hook's input
  and environment cannot move it.

## Adding a rule

1. **Write the test first.** A decision test in `.claude/factory/tests/guard/`, beside
   `table.test.ts` for a file tool or `shell-rules.test.ts` for a shell command. The
   helpers in `helpers.ts` build a workspace in a temporary folder with one frozen and one
   unfrozen component and answer `deny:<id>`, `ask:<id>`, `allow:<id>` or `none`.
2. Add the id to `EXPECTED_ORDER` in `.claude/factory/tests/guard/reasons.test.ts`, and a
   call that the rule refuses to `everyRefusal` there. That test holds every deny reason to
   one or two sentences that start with what to do and hold no line break.
3. Write the rule as one module under `.claude/factory/src/guard/rules/`: an object with
   `id`, a one-line `about` that starts with whom it binds, and `decide(request, world)`,
   which returns `allow(…)`, `ask(…)`, `deny(…)` or `null`. `frozen-file.ts` is the
   simplest model for a file tool, `agent-records-nothing.ts` for a shell command. For a
   step that needs the person, return `personConfirms(…)`, so that `bypassPermissions`
   turns it into a deny.
4. Put the rule into `RULES` in `rules.ts`. **Order matters**: the first answer wins.
5. Run the tests and trace a call:

   ```sh
   node .claude/factory/bin/run-tests.ts .claude/factory tests/guard
   ```

## What the guard does not stop

Say this to anyone who reads a denial as a proof:

- **A program a command starts.** `python3 -c '…'`, a node script or a make recipe writes
  what it likes, unseen. The trace of such a command ends in `decided by   no rule`.
- **Tools outside the matcher**, MCP tools among them, and anything done outside Claude
  Code.
- **A whole folder that arrives frozen.** Copying a component with its records into
  `components/` brings the records along.
- **A verdict file written by hand** in the transient directory, which agents may write
  to. That is why `make report` runs the gates itself and reads no verdict file it finds.
- **Production code run inside a goal.** `make report` on a component with an observed step,
  `make factory-component-gates` and `make factory-final-gate` run the observed re-run in
  their recipes, and so the component's adapter and production code. The guard sees the goal,
  not the recipe: the gate agent runs the component gates without a prompt. No rule allows any
  of the three to another agent, and none allows the final gate to any agent: CI and the
  person run it. The tests, which the final gate runs, load the sample's `tools/model.ts`.
  For the sample the code is the stand-in in `components/bell/connect/production/`, which a
  writer may write.
- **A person who confirms.** An ask is a question, and the freeze tool and `rows.ts` record
  the name they are given. Nor does the guard see whether a row was asked blind: the session
  could put a verdict into the question. The tools write none where it could be read first.

What catches a changed goal in every one of these cases is the gate: `frozen` re-hashes the
files, `approval` holds the two records together, and `frozen-after` hashes them again
after the build.

Not verified: a live session, as said at the top; how an `ask` is shown inside a subagent;
Linux and any file system that tells letter case apart, where the guard only refuses a
little more. In the session that wrote this document, which was a subagent and not a main
session, one shell command that the trace decides as `ask` ran with no prompt. So either
the hooks were not loaded there or an ask is not shown to a subagent; which of the two was
not found out.
