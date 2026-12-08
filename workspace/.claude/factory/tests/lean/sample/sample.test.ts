// Holds the shipped sample component, components/bell, to what is said about it: copied to a
// throw-away components folder it is green on the proof gate, the evidence gate and the connect
// gate at the standard level; the REPORT.md beside it is what the report tool writes from those
// verdicts and the observed re-run, which runs the sample's stand-in for production;
// it is frozen as a draft that no person approved; and the same gates are red for a copy with a
// planted fault and for a component that was only just started.
//
// The sample is a shape to replace. Whoever replaces or removes components/bell replaces or
// removes this folder with it. After a change to the kit's Lean files the report is written
// again with `make report COMPONENT=bell`.
//
// Not shown here: the paranoid level (make factory-final-gate runs it), and that a person
// approved anything. Nobody did, the abstraction of the observed step included.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { run as evidenceTool } from "../../../bin/evidence.ts";
import { run as lakefile } from "../../../bin/lakefile.ts";
import { run as newComponent } from "../../../bin/new-component.ts";
import { run as report } from "../../../bin/report.ts";
import { runTool } from "../../../src/util/run-tool.ts";
import { readManifest } from "../../../src/component/manifest.ts";
import { verifyFrozen } from "../../../src/frozen/frozen-file.ts";
import { readApproval, verifyApproval } from "../../../src/readback/approval.ts";
import { listFiles } from "../../../src/util/paths.ts";
import { answerLines, check, copyComponent, failing, lastLine, runGate, type GateRun } from "./helpers.ts";

const WORKSPACE = join(import.meta.dirname, "..", "..", "..", "..", "..");
const SAMPLE = join(WORKSPACE, "components", "bell");
/** Amendment 7: the sample is frozen under this name, so that no record claims a person approved it. */
const DRAFT_APPROVER = "sample draft, no person approved it";
/** Its rows were answered by an agent, every answer marked as its draft, and the record says so. */
const ROWS_ON_RECORD = "14 behaviour rows answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's)";

let root = "";
let componentsDir = "";
let copy = "";
let proof: GateRun | null = null;
let evidence: GateRun | null = null;
let connect: GateRun | null = null;

before(() => {
  assert.equal(existsSync(join(SAMPLE, "Spec.lean")), true, "components/bell is not there: the sample was removed or replaced, and tests/lean/sample goes with it");
  root = realpathSync(mkdtempSync(join(tmpdir(), "factory-sample-")));
  componentsDir = join(root, "components");
  copy = join(componentsDir, "bell");
  mkdirSync(copy, { recursive: true });
  copyComponent(SAMPLE, copy);
});

after(() => {
  if (root !== "") rmSync(root, { recursive: true, force: true });
});

test("the sample is frozen as a draft: its records agree with its files, and they name no person", () => {
  const approval = readApproval(SAMPLE);
  assert.equal(approval.ok, true);
  if (approval.ok) assert.equal(approval.value.approvedBy, DRAFT_APPROVER);
  // Every answer and every choice about its rows is an agent's draft, and says so.
  if (approval.ok) assert.equal(approval.value.rows.rows.every((row) => row.answer?.draft === true && (row.resolution === null || row.resolution.draft)), true);
  assert.deepEqual(verifyApproval(SAMPLE).problems, []);
  const manifest = readManifest(SAMPLE);
  assert.equal(manifest.ok, true);
  if (manifest.ok) assert.deepEqual(verifyFrozen(SAMPLE, manifest.value).problems, []);
  // No build was run inside the sample's folder.
  for (const name of [".lake", "lake-manifest.json"]) assert.equal(existsSync(join(SAMPLE, name)), false, name);
});

test("the generated files of the sample are what the tools write now: the certificates, evidence.json and lakefile.toml", async () => {
  // A second copy, in a folder that reaches the kit the way the workspace does: the search tool
  // loads the sample's tools/model.ts, which imports the kit by a relative path.
  const regenerated = join(root, "regenerated");
  mkdirSync(join(regenerated, "components", "bell"), { recursive: true });
  symlinkSync(join(WORKSPACE, ".claude"), join(regenerated, ".claude"), "dir");
  copyComponent(SAMPLE, join(regenerated, "components", "bell"));

  const written = await evidenceTool(["bell", "--components-dir", join(regenerated, "components")]);
  assert.equal(written.code, 0, `${written.stdout}${written.stderr}`);
  assert.equal(written.stdout.includes("removed "), false, "the sample holds a certificate that belongs to no answer");
  const generated = ["evidence.json", ...listFiles(SAMPLE, "Certs")];
  assert.equal(generated.length, 9);
  assert.deepEqual(listFiles(join(regenerated, "components", "bell"), "Certs"), listFiles(SAMPLE, "Certs"));
  for (const file of generated) {
    assert.equal(readFileSync(join(regenerated, "components", "bell", file), "utf8") === readFileSync(join(SAMPLE, file), "utf8"), true, `${file} is not what the search tool writes now; write it again with: make evidence COMPONENT=bell`);
  }
  assert.equal(lakefile(["bell", "--check", "--components-dir", join(regenerated, "components")]).code, 0);
});

test("a copy of the sample is green on the proof gate at the standard level", () => {
  proof = runGate("proof", "bell", componentsDir, root);
  assert.equal(lastLine(proof.stdout), "VERDICT green", proof.stdout);
  assert.equal(proof.code, 0);
  assert.equal(proof.verdict.level, "standard");
  assert.deepEqual(failing(proof.verdict), []);
  assert.deepEqual(proof.verdict.goals, [
    { id: 1, status: "proven" },
    { id: 2, status: "proven" },
  ]);
  assert.deepEqual(proof.verdict.wrong, [
    { name: "noDedupe", goal: 1, proven: true },
    { name: "ringsOnNoise", goal: 2, proven: true },
  ]);
  assert.equal(check(proof.verdict, "approval").detail, `approved by ${DRAFT_APPROVER}: 2 goals, 5 frozen files, ${ROWS_ON_RECORD}`);
  assert.equal(check(proof.verdict, "wrong-versions").detail, "2 wrong versions proven wrong; every goal is broken by at least one");
  // Every row an agent answered before the freeze, as its draft, decided again by Lean.
  assert.match(check(proof.verdict, "rows").detail, /^14 of 14 rows decided again by Lean, each as answered at the freeze \(allowed rows up to 4 calls\); goal 1: .*; answered by sample draft, no person answered it \(14 of 14 answers are an agent's draft, not a person's\); the Lean was kept after a mismatch on rows 2, 3 \(keep-lean by sample draft, no person chose it \(an agent's draft\)\)$/);
});

test("a copy of the sample is green on the evidence gate at the standard level, with one switch that holds up nothing", () => {
  evidence = runGate("evidence", "bell", componentsDir, root);
  assert.equal(lastLine(evidence.stdout), "VERDICT green", evidence.stdout);
  assert.equal(evidence.code, 0);
  assert.equal(evidence.verdict.level, "standard");
  assert.deepEqual(failing(evidence.verdict), []);
  // Checked by Lean, in the model: removing `dedupe` changes Q1, removing `pressOnly` changes Q2,
  // and removing `genuine` changes nothing. The last one is the finding the sample shows on purpose.
  assert.deepEqual(answerLines(evidence.verdict), [
    "Q1 all: no",
    "Q1 dedupe: yes",
    "Q1 pressOnly: no",
    "Q1 genuine: no",
    "Q2 all: no",
    "Q2 dedupe: no",
    "Q2 pressOnly: yes",
    "Q2 genuine: no",
  ]);
  assert.equal(check(evidence.verdict, "answers").detail, "8 of 8 answers checked by Lean: 6 no, 2 yes");
});

test("a copy of the sample is green on the connect gate at the standard level: both goals hold for production's step as observed", () => {
  connect = runGate("connect", "bell", componentsDir, root);
  assert.equal(lastLine(connect.stdout), "VERDICT green", connect.stdout);
  assert.equal(connect.code, 0);
  assert.deepEqual(failing(connect.verdict), []);
  assert.deepEqual(connect.verdict.observed, [
    { goal: 1, status: "holds" },
    { goal: 2, status: "holds" },
  ]);
  assert.equal(check(connect.verdict, "approval").detail, `approved by ${DRAFT_APPROVER}: 2 goals, 5 frozen files, ${ROWS_ON_RECORD}`);
});

test("the REPORT.md beside the sample is what the report tool writes from these three verdicts and the observed re-run", () => {
  assert.notEqual(proof, null, "the proof gate did not run");
  assert.notEqual(evidence, null, "the evidence gate did not run");
  assert.notEqual(connect, null, "the connect gate did not run");
  if (proof === null || evidence === null || connect === null) return;
  // The re-run as make report runs it: the harness on the sample itself, from the workspace.
  const rerun = runTool(process.execPath, [join(WORKSPACE, ".claude", "factory", "bin", "observe.ts"), "bell", "--check"], { cwd: WORKSPACE, timeoutMs: 120_000, env: { PATH: "/usr/bin:/bin", HOME: process.env["HOME"] ?? "/" } });
  assert.equal(rerun.kind, "exited");
  const rerunFile = join(root, "rerun.txt");
  writeFileSync(rerunFile, rerun.kind === "exited" ? `${rerun.stdout}${rerun.stderr}` : "");
  assert.equal(lastLine(readFileSync(rerunFile, "utf8")), "OBSERVED-RERUN pass");
  const outcome = report(["bell", "--proof", proof.verdictFile, "--evidence", evidence.verdictFile, "--connect", connect.verdictFile, "--rerun", rerunFile, "--stdout", "--components-dir", componentsDir]);
  assert.equal(outcome.code, 0, outcome.stderr);
  assert.equal(outcome.stdout === readFileSync(join(SAMPLE, "REPORT.md"), "utf8"), true, "components/bell/REPORT.md is not what the gates say now; write it again with: make report COMPONENT=bell");
  // What the report must show of the sample: both goals proven, the idle switch as a finding, and what was not checked.
  for (const line of [
    "- Goal 1: **proven**.",
    "- Goal 2: **proven**.",
    "  - Holds up nothing: a finding for the person.",
    "- Goal 1: **holds for production's step as observed",
    "- The production code beyond its observed step.",
    "- The independent kernels, for the proof gate: its verdict is of the standard level.",
  ]) {
    assert.equal(outcome.stdout.includes(line), true, line);
  }
});

test("planted: a copy whose implementation forgets a rule and whose goal sentence was changed is red, each fault at its own check", () => {
  const broken = join(root, "broken", "components");
  mkdirSync(join(broken, "bell"), { recursive: true });
  copyComponent(SAMPLE, join(broken, "bell"));
  const impl = readFileSync(join(broken, "bell", "Impl.lean"), "utf8");
  assert.equal(impl.includes("(off.contains .dedupe || !rung)"), true);
  // The bell now rings at every press: sub-goal 2 is false of it, so its proof no longer compiles.
  writeFileSync(join(broken, "bell", "Impl.lean"), impl.replace("(off.contains .dedupe || !rung)", "(off.contains .dedupe || true)"));
  const goals = readFileSync(join(broken, "bell", "goals.md"), "utf8");
  writeFileSync(join(broken, "bell", "goals.md"), goals.replace("exactly once", "at least once"));

  const red = runGate("proof", "bell", broken, root, "broken-proof");
  assert.equal(lastLine(red.stdout), "VERDICT red");
  assert.equal(red.code, 1);
  assert.equal(check(red.verdict, "frozen").ok, false);
  assert.match(check(red.verdict, "frozen").detail, /goals\.md/);
  assert.equal(check(red.verdict, "sentences").ok, false);
  assert.equal(check(red.verdict, "build").ok, false);
  assert.match(check(red.verdict, "build").detail, /Proofs\.lean:\d+:\d+: error/);
  assert.deepEqual(red.verdict.goals, [
    { id: 1, status: "unproven" },
    { id: 2, status: "unproven" },
  ]);
  assert.equal(red.verdict.wrong.every((entry) => !entry.proven), true);
});

test("a component that was only just started is refused by the gate, which names each thing that is missing", () => {
  const started = join(root, "started", "components");
  mkdirSync(started, { recursive: true });
  assert.equal(newComponent(["turnstile", "--components-dir", started]).code, 0);
  // What /goals leaves: the person's sentences, and still no Lean.
  writeFileSync(join(started, "turnstile", "goals.md"), "1. The turnstile lets one person through per coin.\n");
  writeFileSync(join(started, "turnstile", "world.md"), "- the coin slot reports a coin only if a coin was really paid.\n");

  const red = runGate("proof", "turnstile", started, root, "started-proof");
  assert.equal(lastLine(red.stdout), "VERDICT red");
  assert.equal(red.code, 1);
  assert.equal(check(red.verdict, "layout").detail, "lakefile.toml is missing");
  assert.equal(check(red.verdict, "manifest").detail, "factory.json is missing");
  assert.match(check(red.verdict, "approval").detail, /approval\.json is missing: nobody approved these goals/);
  assert.match(check(red.verdict, "sentences").detail, /Spec\.lean is missing/);
  assert.equal(check(red.verdict, "build").detail, "the component folder holds no Lean module for this gate to compile");
  for (const id of ["layout", "manifest", "frozen", "approval", "sentences", "build", "goals", "wrong-versions"]) assert.equal(check(red.verdict, id).ok, false, id);
  // No goal is listed, so none can be taken for proven.
  assert.deepEqual(red.verdict.goals, []);
});
