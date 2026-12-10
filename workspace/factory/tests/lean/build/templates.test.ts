// Holds the templates to their claim on real Lean: put together as a component, given their
// certificates by the search tool and frozen as a draft through the kit's own tools, they compile
// in the developer's build and are green on the proof gate and on the evidence gate at the
// standard level. So a writer who keeps the shape of a template starts from something the gates
// accept. A planted fault in the same folder turns the build and the gate red.
//
// What this does not show: anything about a component written after the templates, and the
// paranoid level.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { run as build } from "../../../bin/build.ts";
import { run as evidenceTool } from "../../../bin/evidence.ts";
import { NOT_A_VERDICT } from "../../../src/gate/dev-build.ts";
import { assembleTemplates, makeTempWorkspace, removeTempWorkspace, TEMPLATE_COMPONENT, type TempWorkspace } from "../../scaffold/helpers.ts";
import { freezeAsTheKitWould } from "../gate/harness.ts";
import { answerLines, check, failing, lastLine, runGate, withTransient } from "../sample/helpers.ts";

let workspace: TempWorkspace | null = null;
let dir = "";

function componentsDir(): string {
  if (workspace === null) throw new Error("the templates were not put together");
  return workspace.componentsDir;
}

function scratch(): string {
  if (workspace === null) throw new Error("the templates were not put together");
  return workspace.root;
}

before(async () => {
  workspace = makeTempWorkspace("factory-templates-lean-");
  dir = assembleTemplates(workspace.componentsDir);
  // Step 10: the search tool writes one certificate per answer. Then the freeze, as the kit does it:
  // lakefile.toml, a read-back bundle, one reading per goal, freeze.ts.
  const written = await evidenceTool([TEMPLATE_COMPONENT, "--components-dir", workspace.componentsDir]);
  assert.equal(written.code, 0, `${written.stdout}${written.stderr}`);
  freezeAsTheKitWould(dir, join(workspace.root, "freeze-scratch"));
});

after(() => {
  if (workspace !== null) removeTempWorkspace(workspace);
});

test("the templates compile in the developer's build, which builds nothing in the component folder", () => {
  const outcome = withTransient(join(scratch(), "transient"), () => build([TEMPLATE_COMPONENT, "--components-dir", componentsDir()]));
  assert.deepEqual(outcome.stdout.split("\n"), [
    "ok scan 16 Lean files, no banned construct",
    "ok build compiled 16 modules in a fresh tree from the files read; the kit library with 9 modules",
    "BUILD ok",
    NOT_A_VERDICT,
    "",
  ]);
  assert.equal(outcome.code, 0);
  for (const name of [".lake", "lake-manifest.json"]) assert.equal(existsSync(join(dir, name)), false, name);
});

test("the templates, frozen as a draft, are green on the proof gate at the standard level", () => {
  const proof = runGate("proof", TEMPLATE_COMPONENT, componentsDir(), scratch());
  assert.equal(lastLine(proof.stdout), "VERDICT green", proof.stdout);
  assert.deepEqual(failing(proof.verdict), []);
  assert.equal(proof.verdict.goals.every((goal) => goal.status === "proven"), true);
  assert.equal(proof.verdict.goals.length, 2);
  assert.equal(proof.verdict.wrong.every((entry) => entry.proven), true);
  assert.equal(check(proof.verdict, "obligation:bridge").ok, true);
});

test("the templates are green on the evidence gate, and Lean confirms what their README says of the placeholder model", () => {
  const evidence = runGate("evidence", TEMPLATE_COMPONENT, componentsDir(), scratch());
  assert.equal(lastLine(evidence.stdout), "VERDICT green", evidence.stdout);
  assert.deepEqual(failing(evidence.verdict), []);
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
});

test("planted: a template whose proof no longer fits fails the developer's build by file, line and column, and the gate is red", () => {
  const impl = readFileSync(join(dir, "Impl.lean"), "utf8");
  assert.equal(impl.includes("(off.contains .dedupe || !rung)"), true);
  writeFileSync(join(dir, "Impl.lean"), impl.replace("(off.contains .dedupe || !rung)", "(off.contains .dedupe || true)"));

  const outcome = withTransient(join(scratch(), "transient"), () => build([TEMPLATE_COMPONENT, "--components-dir", componentsDir()]));
  assert.equal(outcome.code, 1);
  const lines = outcome.stdout.trimEnd().split("\n");
  // The developer's build compiles the model too. Its machine is built from Impl, so the
  // certificates written for the old implementation are false now, and the first error in file
  // order is one of them: Lean ran the changed step and found the listed rows wrong.
  assert.match(lines[1] ?? "", /^FAIL build \d+ errors; first: Certs\/Q1_all\.lean:\d+:\d+: error: /);
  assert.deepEqual(lines.slice(2), ["BUILD failed", NOT_A_VERDICT]);

  // The proof gate compiles the proof files only, and stops at the proof of the sub-goal that is now false.
  const red = runGate("proof", TEMPLATE_COMPONENT, componentsDir(), scratch(), "planted-proof");
  assert.equal(lastLine(red.stdout), "VERDICT red");
  assert.equal(check(red.verdict, "build").ok, false);
  assert.match(check(red.verdict, "build").detail, /Proofs\.lean:\d+:\d+: error/);
  assert.equal(red.verdict.goals.every((goal) => goal.status === "unproven"), true);
});
