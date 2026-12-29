// The report's part for production's observed step: the strict reader takes connect verdicts; the
// section "Production's step, as observed" says what the connect gate decided and what the re-run
// showed, with the commit or the plain statement that none was recorded; a broken goal shows the
// table Lean checked and the histories production answered; and the report is clean only with the
// connect gate green and the re-run passed. It never says that production is proven.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderObserved, type ObservedFile } from "../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../src/connect/observed-lean.ts";
import { parseVerdict } from "../../src/report/verdict-file.ts";
import { renderReport } from "../../src/report/render-report.ts";
import { stableStringify } from "../../src/util/stable-json.ts";
import type { Check, Verdict } from "../../src/types.ts";
import { DOPPIO_DID_NOT_RUN } from "../../src/gate/doppio.ts";
import { ALPHA, bellObserved, COMMIT } from "../connect/observed-helpers.ts";
import { inputOf, INPUTS, passingChecks, proofVerdict, section, type Scenario } from "./helpers.ts";

const NO_COMMIT = "with no commit recorded (no repository around the adapter, or no commit yet)";

function ok(id: string, detail: string): Check {
  return { id, ok: true, detail };
}

function connectVerdict(overrides: Partial<Verdict> = {}): Verdict {
  const common = passingChecks("proof").filter((check) => !["obligation:top", "obligation:goal:1", "obligation:goal:2", "obligation:bridge", "goals", "wrong-versions"].includes(check.id));
  const at = common.findIndex((check) => check.id === "table");
  const checks = [
    ...common.slice(0, at + 1),
    ok("observed", "Observed.lean is the text connect/observed.json generates"),
    ...common.slice(at + 1, -1),
    ok("obligation:observed:goal:1", "theorem ObservedProofs.goal1"),
    ok("obligation-absent:observed:goal-broken:1", "not declared"),
    ok("obligation:observed:goal:2", "theorem ObservedProofs.goal2"),
    ok("obligation-absent:observed:goal-broken:2", "not declared"),
    ...common.slice(-1),
    ok("observed-goals", "2 of 2 goals hold for production's step as observed, checked by Lean"),
  ];
  return {
    factory: 1,
    component: "bell",
    gate: "connect",
    verdict: "green",
    level: "standard",
    checks,
    goals: [],
    wrong: [],
    answers: [],
    observed: [
      { goal: 1, status: "holds" },
      { goal: 2, status: "holds" },
    ],
    lean: "4.36.0",
    inputs: INPUTS.split("").reverse().join(""),
    ...overrides,
  };
}

const FACTORY = `{
  "factory": 1,
  "component": "bell",
  "implementationType": "Spec.Handler",
  "implementation": "Impl.handler",
  "goals": [
    { "id": 1, "statement": "Spec.Goal1", "theorem": "Verdict.goal1" },
    { "id": 2, "statement": "Spec.Goal2", "theorem": "Verdict.goal2" }
  ],
  "top": { "statement": "Spec.Goals", "theorem": "Verdict.goals_hold" },
  "bridge": { "statement": "Spec.Bridge", "theorem": "Bridge.holds" },
  "frozen": ["Spec.lean", "factory.json", "goals.md", "world.md", "connect/alpha.sha256"],
  "requireWrongVersionPerGoal": true
}
`;

function observedFiles(file: ObservedFile = bellObserved()): Record<string, string> {
  return {
    "factory.json": FACTORY,
    "connect/observed.json": renderObserved(file),
    "Observed.lean": renderObservedLean(file, "Spec.Handler"),
    "connect/alpha.sha256": `${ALPHA}  components/bell/connect/production/alpha.ts\n`,
  };
}

function rerunPass(commit: string | null): string {
  return `ok observe 2 abstract states, 2 calls, 4 rows, 1 traces replayed, every history of up to 6 calls run (252 steps), ${commit === null ? NO_COMMIT : `at commit ${commit}`}\nok observed-rerun the harness ${commit === null ? NO_COMMIT : `at commit ${commit}`} writes connect/observed.json byte for byte\nOBSERVED-RERUN pass\n`;
}

function report(scenario: Scenario) {
  return renderReport(inputOf(scenario));
}

const PRODUCTION = "## Production's step, as observed";

test("the strict reader takes a connect verdict, which alone has the key observed", () => {
  const text = `${stableStringify(connectVerdict())}\n`;
  const parsed = parseVerdict(text, { component: "bell", gate: "connect" });
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
  assert.deepEqual(parsed.value.observed, connectVerdict().observed);
  const without = { ...connectVerdict() } as Record<string, unknown>;
  delete without["observed"];
  assert.deepEqual(parseVerdict(`${stableStringify(without)}\n`, { component: "bell", gate: "connect" }).ok ? [] : ["refused"], ["refused"]);
  const asProof = parseVerdict(`${stableStringify({ ...connectVerdict(), gate: "proof" })}\n`, { component: "bell", gate: "proof" });
  assert.equal(asProof.ok, false);
  assert.match(asProof.ok ? "" : asProof.problems.join("\n"), /observed is an unknown key/);
  const badStatus = parseVerdict(`${stableStringify(connectVerdict({ observed: [{ goal: 1, status: "proven" as never }] }))}\n`, { component: "bell", gate: "connect" });
  assert.match(badStatus.ok ? "" : badStatus.problems.join("\n"), /observed\[0\]\.status must be one of "holds", "broken", "unproven"/);
  const wrongGate = parseVerdict(text, { component: "bell", gate: "proof" });
  assert.deepEqual(wrongGate.ok ? [] : wrongGate.problems, ["proof verdict: it is a verdict of the connect gate, not of the proof gate"]);
});

test("a paranoid connect verdict made where Doppio cannot run says so, after the proof gate's own line", () => {
  const skipped = (verdict: Verdict): Verdict => ({ ...verdict, level: "paranoid", checks: verdict.checks.map((check) => (check.id === "kernel-independent" ? { ...check, detail: `the kernels accepted the export; ${DOPPIO_DID_NOT_RUN}` } : check)) });
  const lines = (scenario: Scenario): string[] => section(report(scenario).text, "## What was not checked").filter((line) => line.startsWith("- Doppio"));
  const files = observedFiles();
  const connect = skipped(connectVerdict());
  const proof = skipped(proofVerdict());
  assert.deepEqual(lines({ files, connect, rerun: rerunPass(COMMIT) }), ["- Doppio, for the connect gate: it did not run, because it needs x86-64 Linux."]);
  assert.deepEqual(lines({ files, proof, connect, rerun: rerunPass(COMMIT) }), ["- Doppio, for the proof gate: it did not run, because it needs x86-64 Linux.", "- Doppio, for the connect gate: it did not run, because it needs x86-64 Linux."]);
  // With no observed step the connect gate is not spoken of at all.
  assert.deepEqual(lines({ proof }), ["- Doppio, for the proof gate: it did not run, because it needs x86-64 Linux."]);
});

test("a component with no observed step: no connect line, no section, and the report is what it was", () => {
  const plain = report({});
  assert.equal(plain.text.includes(PRODUCTION), false);
  assert.equal(plain.text.includes("Connect gate"), false);
  assert.equal(plain.notClean.some((reason) => reason.includes("connect")), false);
});

test("green, with the re-run passed: each goal holds for production's step as observed, at the commit, checked by Lean", () => {
  const made = report({ files: observedFiles(), connect: connectVerdict(), rerun: rerunPass(COMMIT) });
  assert.deepEqual(made.notClean, []);
  const lines = section(made.text, PRODUCTION);
  assert.ok(lines.includes(`- Goal 1: **holds for production's step as observed at commit \`${COMMIT}\`, checked by Lean** (theorem \`ObservedProofs.goal1\` states \`Spec.Goal1 Observed.handler\`).`), lines.join("\n"));
  assert.ok(lines.some((line) => line.startsWith("Re-run: the harness ran again for this report and wrote `connect/observed.json` byte for byte")));
  assert.ok(lines.includes("Tested, not proven:"));
  assert.ok(lines.includes("- Every history of up to 6 calls, from production's own initial record: 252 steps, each the step of the table."));
  assert.ok(lines.includes("- Whether the commit observed is the one that is deployed."));
  assert.ok(section(made.text, "## Verdicts").some((line) => line.startsWith("- Connect gate: **green**.")));
  assert.doesNotMatch(made.text, /production is proven|production code is proven/i);
});

test("no commit recorded: the section says so in every place that names one", () => {
  const made = report({ files: observedFiles(bellObserved(null)), connect: connectVerdict(), rerun: rerunPass(null) });
  assert.deepEqual(made.notClean, []);
  const lines = section(made.text, PRODUCTION);
  assert.ok(lines.includes("- Goal 2: **holds for production's step as observed with no commit recorded, checked by Lean** (theorem `ObservedProofs.goal2` states `Spec.Goal2 Observed.handler`)."), lines.join("\n"));
  assert.ok(lines.some((line) => line.startsWith(`The table \`connect/observed.json\`, written by the harness ${NO_COMMIT}: 2 abstract states`)));
  assert.ok(lines.some((line) => line.endsWith("No commit ties that run to a version of the code: it is the working tree as it was.")));
  assert.ok(lines.includes("- Which version of the code was observed: no commit was recorded, so nothing ties the table to one."));
});

test("a broken goal: red, named broken, with the table Lean checked and the histories production answered", () => {
  const verdict = connectVerdict({
    verdict: "red",
    observed: [
      { goal: 1, status: "broken" },
      { goal: 2, status: "holds" },
    ],
  });
  const checks = verdict.checks.map((check) =>
    check.id === "obligation:observed:goal:1"
      ? { id: check.id, ok: false, detail: "no constant ObservedProofs.goal1 in the compiled modules" }
      : check.id === "obligation-absent:observed:goal-broken:1"
        ? ok("obligation:observed:goal-broken:1", "theorem ObservedProofs.goal1_broken")
        : check.id === "observed-goals"
          ? { id: check.id, ok: false, detail: "1 of 2 goals hold; goal 1 is broken" }
          : check,
  );
  const made = report({ files: observedFiles(), connect: { ...verdict, checks }, rerun: rerunPass(COMMIT) });
  assert.ok(made.notClean.includes("the connect gate is not green (red)"), made.notClean.join("\n"));
  const lines = section(made.text, PRODUCTION);
  assert.ok(lines.some((line) => line.startsWith(`- Goal 1: **broken by production's step as observed at commit \`${COMMIT}\`**: Lean checked that the observed table breaks it (theorem \`ObservedProofs.goal1_broken\` states \`Not (Spec.Goal1 Observed.handler)\`).`)), lines.join("\n"));
  assert.ok(lines.includes("- From `s0` `{\"rung\":false}`, the call `press`: to `s1` `{\"rung\":true}`, answering `ring`."), lines.join("\n"));
  assert.ok(lines.includes("- `Wrong.noDedupe_breaks_goal1`: `press, press` answered `ring, silent`."));
  // Without a re-run that passed, the table is not said to be production's.
  const unrun = report({ files: observedFiles(), connect: { ...verdict, checks } });
  assert.ok(section(unrun.text, PRODUCTION).some((line) => line.startsWith("- Goal 1: Lean checked that the table in `connect/observed.json` breaks it") && line.includes("**Nothing is said of production**")));
});

test("the re-run failed, is missing or says pass about another file: nothing is said of production, and the report is not clean", () => {
  const failed = report({ files: observedFiles(), connect: connectVerdict(), rerun: "FAIL observed-rerun the harness writes other bytes\nOBSERVED-RERUN fail\n" });
  assert.ok(failed.notClean.includes("the observed re-run did not pass (fail)"));
  const lines = section(failed.text, PRODUCTION);
  assert.ok(lines.some((line) => line.includes("**Nothing is said of production**")));
  assert.ok(lines.includes("- `FAIL observed-rerun the harness writes other bytes`"));
  assert.ok(report({ files: observedFiles(), connect: connectVerdict() }).notClean.includes("the observed re-run did not pass (not-given)"));
  // A pass that names another commit is not this file's pass.
  const other = report({ files: observedFiles(), connect: connectVerdict(), rerun: rerunPass("b".repeat(40)) });
  assert.ok(other.notClean.includes("the observed re-run did not pass (unusable)"));
  // An observed step without a connect verdict is a missing verdict, said in both places.
  const noVerdict = report({ files: observedFiles(), rerun: rerunPass(COMMIT) });
  assert.ok(noVerdict.notClean.includes("the connect gate is not green (not-given)"));
  assert.ok(section(noVerdict.text, "## Verdicts").includes("- Connect gate: **no verdict**. No connect verdict file was given."));
  assert.ok(section(noVerdict.text, PRODUCTION).some((line) => line.startsWith("- Goal 1: **unproven** for production's step as observed: no connect verdict was given")));
});
