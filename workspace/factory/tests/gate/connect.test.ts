// The connect gate's pieces that run no Lean: its command line, its modules, the files it reads,
// the request it sends the auditor, the `observed` check, what it concludes from its lines, and
// its verdict file, which alone holds the key `observed`.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { classifyPath, mayBeFrozen } from "../../src/component/closed-world.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { folderLakefile } from "../../src/component/lakefile.ts";
import { componentModules, CONNECT_MODULES } from "../../src/component/modules.ts";
import { renderObserved } from "../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../src/connect/observed-lean.ts";
import { parseArgs } from "../../src/gate/args.ts";
import { connectRequest, expectedLines, requestFor } from "../../src/gate/audit-request.ts";
import { readByGate, type ComponentRead } from "../../src/gate/component-inputs.ts";
import { connectOutcome } from "../../src/gate/outcome.ts";
import { observedCheck } from "../../src/gate/text-checks.ts";
import { assembleVerdict, verdictJson } from "../../src/gate/verdict.ts";
import type { Check } from "../../src/types.ts";
import { withTempDir } from "../component/helpers.ts";
import { ALPHA, bellObserved, COMMIT } from "../connect/observed-helpers.ts";
import { bad, GROUND, MANIFEST, ok, WRONG } from "./samples.ts";

const CONTEXT = { componentModules: ["Bridge", "Observed", "ObservedProofs", "Spec"], frozenModules: ["Spec"], docConstants: ["Spec.Goal1"] };

test("the command line takes connect, and the connect gate compiles Spec, Bridge, Observed and ObservedProofs and nothing of Impl", () => {
  assert.equal(parseArgs(["connect", "bell", "--paranoid"])?.gate, "connect");
  assert.equal(parseArgs(["observed", "bell"]), null);
  withTempDir((root) => {
    const dir = join(root, "bell");
    mkdirSync(join(dir, "connect", "production"), { recursive: true });
    for (const file of ["Spec.lean", "Bridge.lean", "Impl.lean", "Proofs.lean", "Verdict.lean", "Wrong.lean", "Table.lean", "Model.lean", "Observed.lean", "ObservedProofs.lean", "connect/observed.json", "connect/alpha.sha256", "connect/production/alpha.ts", "connect/production/bell.ts"]) {
      writeFileSync(join(dir, file), "");
    }
    const listed = listComponentFiles(dir, { frozen: [] });
    assert.deepEqual(listed.problems, []);
    assert.deepEqual(componentModules(listed.files, "connect"), ["Bridge", "Observed", "ObservedProofs", "Spec"]);
    assert.equal(componentModules(listed.files, "proof").includes("Observed"), false);
    assert.equal(componentModules(listed.files, "evidence").includes("ObservedProofs"), false);
    // The folder's lakefile lists every module present, the connect gate's among them.
    assert.match(folderLakefile("bell", listed.files), /"Observed",\n {2}"ObservedProofs",/);
  });
  assert.deepEqual(CONNECT_MODULES, ["Spec", "Bridge", "Observed", "ObservedProofs"]);
});

test("the closed world: who writes each file of the observed step, and which may be frozen", () => {
  assert.deepEqual(classifyPath("connect/observed.json"), { kind: "generated", leanModule: null });
  assert.deepEqual(classifyPath("Observed.lean"), { kind: "generated", leanModule: "Observed" });
  assert.deepEqual(classifyPath("ObservedProofs.lean"), { kind: "written", leanModule: "ObservedProofs" });
  assert.deepEqual(classifyPath("connect/alpha.sha256"), { kind: "written", leanModule: null });
  assert.deepEqual(classifyPath("connect/production/alpha.ts"), { kind: "written", leanModule: null });
  assert.equal(classifyPath("connect/production/notes.md"), null);
  assert.equal(classifyPath("connect/production/deep/alpha.ts"), null);
  assert.equal(mayBeFrozen("connect/alpha.sha256"), true);
  assert.equal(mayBeFrozen("connect/observed.json"), false);
});

test("the connect gate reads observed.json and the approval; the other two gates read neither unless the manifest freezes it", () => {
  for (const path of ["connect/observed.json", "connect/alpha.sha256"]) {
    assert.equal(readByGate(path, "connect"), true, path);
    assert.equal(readByGate(path, "proof"), false, path);
    assert.equal(readByGate(path, "evidence"), false, path);
  }
  assert.equal(readByGate("connect/production/alpha.ts", "connect"), false);
  assert.equal(readByGate("Observed.lean", "proof"), true, "every gate scans every Lean file");
});

test("the request: per goal a required theorem and an optional one that it is broken, in ObservedProofs, about Observed.handler declared in Observed", () => {
  const request = connectRequest(MANIFEST, CONTEXT);
  assert.deepEqual(requestFor("connect", MANIFEST, WRONG, null, CONTEXT), request);
  assert.deepEqual(request.obligations, [
    { id: "observed:goal:1", theorem: "ObservedProofs.goal1", type: { app: ["Spec.Goal1", "Observed.handler"] }, optional: false, module: "ObservedProofs" },
    { id: "observed:goal-broken:1", theorem: "ObservedProofs.goal1_broken", type: { not: { app: ["Spec.Goal1", "Observed.handler"] } }, optional: true, module: "ObservedProofs" },
    { id: "observed:goal:2", theorem: "ObservedProofs.goal2", type: { app: ["Spec.Goal2", "Observed.handler"] }, optional: false, module: "ObservedProofs" },
    { id: "observed:goal-broken:2", theorem: "ObservedProofs.goal2_broken", type: { not: { app: ["Spec.Goal2", "Observed.handler"] } }, optional: true, module: "ObservedProofs" },
  ]);
  assert.deepEqual(request.specConstants, ["Spec.Handler", "Spec.Goal1", "Spec.Goal2"]);
  assert.deepEqual(request.declaredIn, [{ constant: "Observed.handler", module: "Observed" }]);
  assert.deepEqual(request.importRules, [
    { module: "Bridge", mayImport: ["Spec"] },
    { module: "Observed", mayImport: ["Spec"] },
  ]);
  assert.equal(request.conjunction, null);
  assert.deepEqual(
    expectedLines(request).map((line) => line.present),
    ["request", "load", "obligation:observed:goal:1", "obligation:observed:goal-broken:1", "obligation:observed:goal:2", "obligation:observed:goal-broken:2", "spec:Spec.Handler", "spec:Spec.Goal1", "spec:Spec.Goal2", "declared:Observed.handler", "doc:Spec.Goal1", "imports", "closed-world", "replay", "flags", "tables"],
  );
});

function readOf(files: Readonly<Record<string, string>>): ComponentRead {
  const map = new Map(Object.entries(files).map(([path, text]) => [path, { label: path, bytes: Buffer.from(text, "utf8"), sha256: "" }] as const));
  return { listed: [], walkProblems: [], readProblems: [], files: map as unknown as ComponentRead["files"] };
}

test("`observed`: the byte check, the approved abstraction, and the freeze of connect/alpha.sha256", () => {
  const approval = `${ALPHA}  components/bell/connect/production/alpha.ts\n`;
  const files = { "connect/observed.json": renderObserved(bellObserved()), "Observed.lean": renderObservedLean(bellObserved(), "Spec.Handler"), "connect/alpha.sha256": approval };
  const frozen = { ...MANIFEST, frozen: [...MANIFEST.frozen, "connect/alpha.sha256"] };
  assert.deepEqual(observedCheck(readOf(files), frozen), {
    id: "observed",
    ok: true,
    detail: `Observed.lean is the text connect/observed.json generates (2 abstract states, 2 calls, 4 rows, production commit ${COMMIT}); the abstraction is the approved one`,
  });
  assert.deepEqual(observedCheck(readOf(files), MANIFEST), {
    id: "observed",
    ok: false,
    detail: "factory.json does not freeze connect/alpha.sha256: the person approves the abstraction at /freeze, with the goals",
  });
  assert.equal(observedCheck(readOf({}), frozen).detail, "no observed step (neither connect/observed.json nor Observed.lean exists): run the production harness");
  assert.equal(observedCheck(readOf({ ...files, "Observed.lean": "-- by hand\n" }), frozen).detail, "Observed.lean is not the text connect/observed.json generates (first difference at line 1): run connect.ts observed for this component");
});

const LINES: Check[] = [...GROUND, ok("observed"), ok("obligation:observed:goal:1"), ok("obligation-absent:observed:goal-broken:1"), ok("obligation:observed:goal:2"), ok("obligation-absent:observed:goal-broken:2")];

function replaced(lines: readonly Check[], id: string, by: Check): Check[] {
  return lines.map((line) => (line.id === id ? by : line));
}

test("the conclusion: holds, broken, unproven, and nothing on a broken ground", () => {
  assert.deepEqual(connectOutcome(MANIFEST, LINES), {
    observed: [
      { goal: 1, status: "holds" },
      { goal: 2, status: "holds" },
    ],
    checks: [ok("observed-goals", "2 of 2 goals hold for production's step as observed, checked by Lean")],
  });
  const broken = replaced(replaced(LINES, "obligation:observed:goal:1", bad("obligation:observed:goal:1")), "obligation-absent:observed:goal-broken:1", ok("obligation:observed:goal-broken:1"));
  assert.deepEqual(connectOutcome(MANIFEST, broken), {
    observed: [
      { goal: 1, status: "broken" },
      { goal: 2, status: "holds" },
    ],
    checks: [bad("observed-goals", "1 of 2 goals hold; goal 1 is broken by production's step as observed: Lean checked a history that breaks it (ObservedProofs.goal1_broken)")],
  });
  const both = replaced(LINES, "obligation-absent:observed:goal-broken:2", ok("obligation:observed:goal-broken:2"));
  assert.equal(connectOutcome(MANIFEST, both).observed[1]?.status, "unproven");
  assert.match(connectOutcome(MANIFEST, both).checks[0]?.detail ?? "", /goal 2 has a theorem that it holds and one that it is broken: the two contradict each other/);
  const missing = replaced(LINES, "obligation:observed:goal:2", bad("obligation:observed:goal:2"));
  assert.match(connectOutcome(MANIFEST, missing).checks[0]?.detail ?? "", /goal 2 is unproven for production's step as observed$/);
  // The byte check failed: whatever the obligations say, nothing holds.
  const ground = replaced(LINES, "observed", bad("observed"));
  assert.deepEqual(connectOutcome(MANIFEST, ground), {
    observed: [
      { goal: 1, status: "unproven" },
      { goal: 2, status: "unproven" },
    ],
    checks: [bad("observed-goals", "not established: the check observed failed, and no theorem counts on that ground")],
  });
});

test("the verdict file: only a connect verdict has the key observed", () => {
  const parts = { component: "bell", level: "standard" as const, checks: [ok("observed-goals")], goals: [], wrong: [], answers: [], lean: "4.36.0", inputs: "0".repeat(64) };
  const connect = assembleVerdict({ ...parts, gate: "connect", observed: [{ goal: 1, status: "holds" }] });
  assert.deepEqual(connect.observed, [{ goal: 1, status: "holds" }]);
  assert.match(verdictJson(connect), /"observed":\[\{"goal":1,"status":"holds"\}\]/);
  assert.equal(Object.hasOwn(assembleVerdict({ ...parts, gate: "proof" }), "observed"), false);
  assert.equal(Object.hasOwn(assembleVerdict({ ...parts, gate: "proof", observed: [{ goal: 1, status: "holds" }] }), "observed"), false);
});
