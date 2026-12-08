---
description: Build a frozen component, with the bridge first, then the code and its proofs in a write, gate, fix loop, then the wrong versions, until the proof gate prints VERDICT green
argument-hint: <component>
---

# Prove — build and prove against the frozen goals

Writer agents write and rewrite freely here. Only the gate says done.

**Steps of `FACTORY.md`: 6, 7, 8, 9.**

## Arguments

`$ARGUMENTS` is the component. With none, ask. Without `frozen.sha256` in its folder, stop:
nothing is proven against goals the person has not approved; suggest `/freeze <component>`.

## Who decides what

- **The person decides** only what comes back to them: a goal false as written, a goal still
  unproven, a goal no wrong version breaks, a rule the probe says holds up no goal, sub-goals too
  weak to carry the goals.
- **Lean and the gate decide** whether the work is done: the line `VERDICT green` from
  `make factory-proof-gate COMPONENT=<component>`. Not a writer's report, not `BUILD ok`.
- You start one agent at a time and carry lines between them, word for word.

## Steps

One agent at a time on the component: a file that changes while the gate runs fails
`frozen-after`. After a thaw and a new freeze, run the gate (step 4) first: the old files may
still prove the new goals.

1. **The bridge**, only when `bridge` in `factory.json` is not `null`. Start a `factory-writer`:

   ```
   Component: <component>
   Task: bridge
   ```

   It is settled when the writer quotes a line that starts with `ok obligation:bridge`; the
   verdict is red then, because no goal is proven yet. A bridge that will not prove means the
   sub-goals are too weak or a goal is false: both are frozen, so it goes to the person. Do not go
   on over an unproven bridge.
2. **The code and the proofs.** Start a `factory-writer`:

   ```
   Component: <component>
   Task: implementation
   ```

   Before it proves anything, the writer runs the probe on its implementation:

   ```
   node .claude/factory/bin/probe.ts <component>
   ```

   Compiled Lean tests each goal that has a check, over every history up to six calls, on the
   implementation, on it with each rule removed, and on each wrong version; each counterexample
   comes with a proof Lean checked. A counterexample for the implementation goes back to the writer
   as a fault in `Impl.lean`; "no counterexample" is the tool's claim, never evidence; a rule
   nothing breaks goes to the person, as in `/understand`. Its last line starts with `PROBE`.
   It is done when every check but `wrong-versions` passes and the `goals` line reads
   `ok goals <n> of <n> goals proven`. A goal the writer cannot prove ends as a goal false as
   written (a theorem `Verdict.goalN_false`), as a goal refuted for this implementation (a theorem
   `Verdict.goalN_refuted`, from the probe's proof, while the code is not fixed), or as an honest
   unproven goal, never a `sorry`: each goes to the person, and changing the goal costs a thaw.
3. **The wrong versions.** Start a `factory-writer`:

   ```
   Component: <component>
   Task: wrong-versions
   ```

   A goal that no wrong version breaks may say nothing: start a `factory-breaker` with that goal
   as its lead, and record a finding as `/spec` does; it blocks the next approval until the
   person marks it.
4. **The gate.** Start a `factory-gate`:

   ```
   The goal to run: make factory-proof-gate COMPONENT=<component>
   ```

   - `VERDICT green` is done.
   - On `VERDICT red`, take its `firstFailingCheck`. **A failed proof goes back to the writer.**
     Start one with the task that owns the file and the gate's lines, word for word, then the gate
     again. `/gate <component>` says who acts on each check; a check that names a frozen file, a
     record, the kit or the toolchain is the person's.
   - A `verdict` of `none` is not a result: tell the person what `blocked` says.
   - After three rounds on the same failing check, stop and tell the person what was tried and
     what the check still prints.

## Tell the person

The `VERDICT` line word for word and the level it ran at (`PARANOID=1` adds the independent
kernels, and belongs in `/report` and CI); each goal as proven, false as written or unproven; and
what green does not cover: every goal holds in the model, checked by Lean, for the Lean
implementation; every row the person answered was decided again by Lean as answered, "allowed"
only up to the bound the rows were generated with; and the production code is not covered until
`/connect` ties it. Then suggest
`/understand <component>`.
