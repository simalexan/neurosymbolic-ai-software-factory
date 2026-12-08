---
description: Tie the Lean core of a component to the code that runs in production, cheapest way first or by its observed step, and write one contract test per assumption about the real services
argument-hint: <component>
---

# Connect — tie the proof to production

Lean checks only the Lean version. Until something ties the two, the production code is a copy
that can drift, and every assumption about a real service is only a sentence. This command closes
as much of that gap as the person chooses, and says what stays open.

**Steps of `FACTORY.md`: 13, 14.**

## Arguments

`$ARGUMENTS` is the component. With none, ask. Without `frozen.sha256` in its folder, stop and
suggest `/freeze <component>`.

## Who decides what

- **The person decides** how the Lean core is tied to production, where the production code
  lives, against which account and environment a contract test may run, and whether an
  assumption nobody can test stays on trust.
- **Lean and the gate decide** about the Lean side only. With a `Table.lean`, the proof gate
  compiles it with the proofs, and its `table` check fails unless it is byte for byte what
  `connect/table.json` generates. With an observed step, the connect gate proves the goals of the
  handler generated from `connect/observed.json`, and its `observed` check fails unless
  `Observed.lean` is that text and the abstraction is the approved one. No gate runs production
  code or a contract test; the observed re-run, which runs production code, is the person's to
  start and CI's.
- You say after every step what is tied and what is still a separate copy.

## Steps

1. **Where things stand.** Show the person the trust list, one line per `Assumption:` and
   `Bound:` line of `Spec.lean`:

   ```
   node .claude/factory/bin/trust-list.ts <component>
   ```

2. **Choose the tie**, with AskUserQuestion, cheapest first: one data file that both the Lean and
   production read (the kit generates the Lean side); tests that run both on many inputs and
   compare (a test, not a proof; they live with production); generating one from the other
   (the generator is the person's to build and trust); or the observed step: production's own
   decision code, run by a harness through an abstraction the person approves, with the goals
   proven of the table it observed (step 5 below). The observed step needs a small state: at most
   1,000 abstract states and calls that carry no data.
3. **The shared table.** Start a `factory-writer`:

   ```
   Component: <component>
   Task: connect
   ```

   It writes `connect/table.json` and generates `Table.lean` with
   `node .claude/factory/bin/connect.ts table <component>`, whose `note:` line says when
   `make lakefile COMPONENT=<component>` is due. `Impl.lean` must build its handler from the
   table; no tool checks that it does. `Impl.lean` changed, so start a `factory-gate`:

   ```
   The goal to run: make factory-proof-gate COMPONENT=<component>
   ```

   The table is tied on the Lean side only at `VERDICT green`. Production must read the very same
   file; TypeScript can use `loadTable` and `lookupRow` from
   `.claude/factory/src/connect/load-table.ts`, which refuse what the generator refuses.
4. **One contract test per assumption.** List them:

   ```
   node .claude/factory/bin/connect.ts contracts <component>
   ```

   It ends in `CONTRACTS pass (…)` or `CONTRACTS fail (…)` and runs nothing. For each assumption
   without a test, a `factory-writer` with the task `connect` writes
   `connect/contracts/<name>.test.ts`, whose first line is `// Assumption: <sentence>`, word for
   word. The person names the account and environment first; credentials come from the
   environment of the run, never from a file. Run them only when the person says so, and only
   once `connect/contracts/` holds a test file:

   ```
   node .claude/factory/bin/run-tests.ts components/<component> connect/contracts
   ```

   Read the line of counts, not only the last line: one passing test beside three skipped ones
   still ends in `TESTS PASS`, and a skipped test tested nothing.

5. **The observed step.** A `factory-writer` with the task `connect` writes the adapter: a
   TypeScript file that imports production's own initial record and step (never a copy), and says
   how a production record reads as the Spec's terms (the abstraction α), which records and
   messages stand for each abstract state and call (γ), and the history depth. The sample's
   stand-in lives in `connect/production/`; a real component keeps its adapter with its production
   code. The harness runs production's code, so the person runs it, or confirms it when the guard
   asks:

   ```
   node .claude/factory/bin/observe.ts <component>
   ```

   For an adapter elsewhere, add `--adapter <file>`. It writes `connect/observed.json`, or ends in
   `OBSERVE refused (…)` with a finding: the abstraction hides state that production reads, which
   goes back to the person who approves it. Its first line ends with the commit it recorded, or
   with `with no commit recorded (…)` when the adapter's folder is in no repository or one with no
   commit yet; say which to the person. The writer then generates `Observed.lean` with
   `node .claude/factory/bin/connect.ts observed <component>` and proves each goal of
   `Observed.handler` in `ObservedProofs.lean`.
6. **The person approves the abstraction.** Show the adapter's source, the abstract states of
   `connect/observed.json` and the depth. `connect/alpha.sha256` holds the adapter's SHA-256 and
   path, one line, as `shasum -a 256 <adapter>` prints it; `factory.json` lists it under `frozen`,
   so the approval is a thaw and a freeze, `/freeze <component>`, by the person. A changed adapter
   goes back to the person the same way. Then start a `factory-gate`:

   ```
   The goal to run: make factory-connect-gate COMPONENT=<component>
   ```

   A goal broken by production's step makes it red, with the goal named `broken`: a finding about
   production, which goes to the person. The gate never runs production: whether the table is what
   production does is the re-run's, which the person runs or confirms, and CI runs with the final
   gate:

   ```
   make observed-rerun COMPONENT=<component>
   ```

   It ends in `OBSERVED-RERUN pass` or `OBSERVED-RERUN fail`.

## Tell the person

Which way ties the Lean core to production and what it leaves unchecked; each assumption with its
contract test or the word "untested"; and that a failing contract test means `world.md` is wrong,
which goes back to the person through a thaw. Never say the production code is proven: with a
shared table, the Lean core and the production code read one table, and every goal holds in the
model for that table, checked by Lean. With an observed step, a goal holds for production's step
as observed at the commit the file records (or with no commit recorded, which you say), checked by
Lean, beside `OBSERVED-RERUN pass`; what the abstraction hides beyond the records and histories the
harness ran, and everything around the step, is tested or unchecked, not proven. Then suggest
`/report <component>`.
