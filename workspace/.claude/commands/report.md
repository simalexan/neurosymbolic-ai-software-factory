---
description: Run the gates on a component afresh, and the observed re-run where there is an observed step, write its report from what they printed, and check that the report says what was proven, what is trusted and what was not checked
argument-hint: <component>
---

# Report — re-check, and say exactly what holds

The report is what leaves the factory: each goal as proven, false as written or unproven, the
trust list, and what was not checked. It is built from the verdicts of this run only, never from
an agent's word or a verdict file found on disk.

**Steps of `FACTORY.md`: 15.**

## Arguments

`$ARGUMENTS` is the component. With none, ask. Without `frozen.sha256` in its folder, stop:
there is nothing to report on goals nobody approved; suggest `/freeze <component>`.

## Who decides what

- **The person decides** whether what the report leaves open is acceptable (an unproven goal, an
  untested assumption, a bound, production code that is not tied) and whether the change ships.
- **Lean and the gate decide** every status in the report: `REPORT.md` is built from the
  verdicts of this run, the lines of the observed re-run of this run, and the component's files.
- You run one goal, relay its lines, and add no word of your own to `REPORT.md`.

## Steps

1. **Run the gates and write the report**, yourself, in the foreground, with the Bash timeout
   `600000`, and with no writer at work on the component:

   ```
   make report COMPONENT=<component> PARANOID=1
   ```

   It runs the proof gate, the evidence gate when there is a `model.json`, and the connect gate and
   the observed re-run when there is a `connect/observed.json`, into a folder of its own. The
   re-run runs the component's production code through its adapter, so the guard does not see it:
   run the report on a component with an observed step only when the person has said so. It never
   reads a verdict file it finds. A red verdict and a failed re-run do not stop it; a gate that
   could not run does, with `REPORT not written: the proof gate could not run, so there is no verdict to report`
   or the same for the evidence gate or the connect gate. Its lines end in `wrote <component>/REPORT.md`, one
   `not clean: <reason>` per reason, and `REPORT clean` or `REPORT not clean`. The tool exits 1
   for "not clean", and `make` adds `make: *** [report] Error 1`. That means: the report is not
   clean. It does not mean that the report failed. Relay each `not clean:` line as printed.
   `PARANOID=1` adds the independent kernels; leave it out only when the person asks for a quick
   report, and say that it is one. After a paranoid report on the sample `bell`, run
   `make report COMPONENT=bell` once more: a test of the kit holds it to its standard report.
2. **Read `REPORT.md`.** Its sections: `## Verdicts`, `## Problems in the component's files` (only
   when there are any), `## Goals`, `## Wrong versions`, `## Trust list`,
   `## Answers in the model`, `## What holds up each answer`, `## Production's step, as observed`
   (only with an observed step), `## What was not checked`. A part that is missing is a fault to
   tell the person; never write it in by hand.
3. **Check the words**:

   ```
   node .claude/factory/bin/check-claims.ts components/<component>/REPORT.md
   ```

   It ends in `CLAIMS pass (…)` or `CLAIMS fail (…)`; the report tool refuses a report that fails
   it, so a finding is a fault of the tool.
4. **On every change**, CI runs the final gate: the type check, the tooling tests, and the gates
   at the paranoid level for every frozen component, with the observed re-run where there is an
   observed step. Whether CI runs it is a fact to check: look for `.github/workflows/gates.yml`
   at the repository root. No agent runs `make factory-final-gate`: on one Mac it took from
   8 min 16 s to 10 min 13 s, and one Bash command stops at 10 minutes. The person runs it in a
   terminal of their own. When the person asks for the gates of every frozen component here,
   which run the observed re-run too, start a `factory-gate`:

   ```
   The goal to run: make factory-component-gates
   ```

   Its closing line starts with `COMPONENT GATES green:` or `COMPONENT GATES red:`. It runs no
   tests: it is the final gate's part that reads the components, not the final gate.

## Tell the person

The report in its own words: the `REPORT clean` or `REPORT not clean` line with every `not clean:`
line, each goal and its status, the trust list, and what was not checked. With an observed step,
each goal as the report words it, "holds for production's step as observed" at the commit it names
or with no commit recorded, and never that production is proven. Never restate a status
in other words and never round up: unproven is not "nearly proven". The gate catches mistakes and
shortcuts; it is not a sandbox against a determined attacker. The decision that follows is theirs.
