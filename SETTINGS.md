# Settings

All wiring is in `workspace/.claude/settings.local.json`. The file holds three keys, `env`,
`permissions` and `hooks`, and nothing else. `.claude/factory/tests/guard/settings.test.ts`
fails when another key appears, when the two hooks are not wired as below, or when the
places that name the transient directory disagree.

Paths in this document are relative to `workspace/` unless they start with `workspace/`.

## Entry by entry

| Entry | Value | What it does |
| :-- | :-- | :-- |
| `env.FACTORY_TRANSIENT_DIR` | `/tmp/lean-factory` | the kit's scratch directory, given to every process of a session |
| `permissions.additionalDirectories` | `["/tmp/lean-factory"]` | lets a session work in the transient directory, which lies outside the project |
| `permissions.allow` | `Read(//tmp/lean-factory/**)`, `Edit(//tmp/lean-factory/**)` | reading and editing there needs no prompt. In a permission rule an absolute path starts with two slashes |
| `hooks.PreToolUse` | matcher `Edit\|MultiEdit\|Write\|NotebookEdit\|Read\|Grep\|Glob\|Bash`; command `node "$CLAUDE_PROJECT_DIR"/.claude/factory/bin/guard.ts`; timeout 30 seconds | the guard, before each of those tools ([GUARD.md](GUARD.md)) |
| `hooks.PostToolUse` | matcher `Edit\|MultiEdit\|Write`; command `node "$CLAUDE_PROJECT_DIR"/.claude/factory/bin/scan-edited-file.ts`; timeout 60 seconds | the scan, after each edit ([SCAN-HOOK.md](SCAN-HOOK.md)) |

More on each:

- **The transient directory** holds what the kit makes and throws away:
  `build/gate-XXXXXX/`, the trees of the gate and of the developer's build; `verdicts/`,
  the verdict files of the make gate goals; `readback/<component>/`, the reader's bundle;
  `readings/<component>/`, the reader's answer and the readings `read-back.ts save` writes
  from it; `breaker/`, the breaker's scratch folders; and the short-lived folders of `make report`
  and `make test-lean`. Every tool reads it through one module,
  `.claude/factory/src/util/transient-dir.ts`: the value of `FACTORY_TRANSIENT_DIR` when
  that is an absolute path, otherwise `/tmp/lean-factory`. The `makefile` asks the same
  module.
- **The guard's matcher** is the list `GUARDED_TOOLS` in
  `.claude/factory/src/guard/request.ts`, joined by `|`. A tool that is not in the matcher
  never reaches the guard.
- **Both commands are paths below the project folder.** Claude Code has to start in
  `workspace/`: that is where this settings file is, and where
  `.claude/factory/bin/guard.ts` is.
- **The timeouts** are set on purpose. The settings test accepts 10 to 120 seconds.

What the file leaves out, on purpose: no default permission mode, no `deny` or `ask` list,
no `bypassPermissions`, no `disableAllHooks`, no model and no personal preference. The
settings test refuses each of these words. The file changes how a session behaves in two
ways only: the two hooks, and no prompt inside the transient directory.

## What a session needs

- **Node 24 on the `PATH`.** Both hooks start `node` on a `.ts` file, with no build step.
  The kit was run on Node 24.15.
- **A session started in `workspace/`.**
- **No `--permission-mode bypassPermissions` for a step that needs the person.** In that
  mode the guard denies the freeze and `read-back.ts resolve` where it would otherwise ask,
  and tells Claude to have the person run the step in a terminal of their own.

## When settings load

- **Settings and agent definitions load at session start.** After you copy or change
  `settings.local.json`, a file in `.claude/agents/` or a skill in `.claude/skills/`, start a
  new session. Two fields of the agent definitions are newer than the rest: `skills`, which
  preloads the writer's and the breaker's skills, and `omitClaudeMd`, which starts the reader
  without any `CLAUDE.md` and needs Claude Code 2.1.271 or later.
- **Hook edits may be picked up by sessions that are already running.** Treat a change to
  the `hooks` block as live at once in every open session of this workspace: a guard that
  starts to refuse, or stops, in the middle of someone's work. To switch the hooks off for
  a while, close the sessions, or take the block out and start new ones.
- **A hook that cannot start does not block.** By the hook protocol as the guard's source
  records it, Claude Code shows a hook error and the call goes on. The seat belt is then
  off, with a notice on every call.

None of the three was observed for this document. No session with these hooks loaded was
watched; the two hooks were run only as child processes fed an input of the documented
shape.

## When the transient directory moves

Change these together:

1. `env.FACTORY_TRANSIENT_DIR` in `.claude/settings.local.json`.
2. `permissions.additionalDirectories` there.
3. The two `permissions.allow` entries there. Keep the two leading slashes.
4. `DEFAULT_TRANSIENT_DIR` in `.claude/factory/src/util/transient-dir.ts`, so that a tool
   started outside Claude Code looks in the same place. Such a tool does not get the `env`
   block: a terminal of your own uses the default unless you export the variable there.
5. The value `.claude/factory/tests/guard/settings.test.ts` pins.

Then run the tests of the guard, which fail while the places disagree:

```sh
node .claude/factory/bin/run-tests.ts .claude/factory tests/guard
```

Some prose names the default path too. From the repository root this lists every file:

```sh
grep -rIl --exclude-dir=node_modules 'lean-factory' .
```

Three rules for where it may go:

- **An absolute path.** A relative value is ignored and the default is used.
- **Not under a folder named `.claude`.** The guard refuses every factory agent a write
  under such a folder, so the agents could then write none of their scratch files.
- **Somewhere a build may run.** A gate tree is about 110 MB while it exists. In the
  container, `/tmp/lean-factory` is inside the container and gone when it exits
  ([CONTAINER.md](CONTAINER.md#mounts)).

The directory is open to the agents apart from `readback/`. Nothing in it is trusted:
`make report` runs the gates itself and reads no verdict file it finds there.

## Sharing the setup

Claude Code treats `settings.local.json` as a personal file, and a machine may ignore it
in git through a user-level ignore file. The machine this was written on does. The
repository's `.gitignore` therefore ends with a line that takes this one file back:

```
!workspace/.claude/settings.local.json
```

A rule in the repository wins over a user-level one, so the file is committed with the
rest. To check, from the repository root:

```sh
git check-ignore -v workspace/.claude/settings.local.json
```

It names the rule that decides, or prints nothing when no rule speaks of the file. A rule
that starts with `!` keeps the file, and so does no rule at all; any other rule ignores
it. On the machine this was written on it printed the `!` line of the repository's
`.gitignore`. **A clone made from a commit without that file has no guard and no scan
hook**, and nothing warns about it: the gates work all the same, because no verdict rests
on a hook.
