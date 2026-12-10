// What stands behind the scan. The gate refuses to compile a file the scan refused, so a full
// gate run on the kernel-skipping cheat ends at `scan`. This test feeds the same files straight to
// the later steps, the gate's own functions, to show that each of them stops the cheat by itself:
// the build lets it through, and the auditor's replay, leanchecker and every independent kernel
// refuse it. The top theorem has exactly the approved type and rests on no axiom, so nothing else would.
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { componentModules, frozenModules } from "../../../src/component/modules.ts";
import { runAudit } from "../../../src/gate/audit.ts";
import { requestFor } from "../../../src/gate/audit-request.ts";
import { kitLibraryModules, runBuild, writeBuildTree } from "../../../src/gate/build.ts";
import { readComponent } from "../../../src/gate/component-inputs.ts";
import { scrubber } from "../../../src/gate/detail.ts";
import { elanHome } from "../../../src/gate/hermetic.ts";
import { runIndependentKernels } from "../../../src/gate/kernel-independent.ts";
import { runKernel } from "../../../src/gate/kernel.ts";
import { checkKit, readKit } from "../../../src/gate/kit-files.ts";
import { PARANOID_KERNELS } from "../../../src/gate/pins.ts";
import { expectedDocStrings, manifestCheck, scanCheck, snapshotFiles } from "../../../src/gate/text-checks.ts";
import { checkToolchain } from "../../../src/gate/toolchain.ts";
import { createTree, hermeticOf, removeTree } from "../../../src/gate/tree.ts";
import { assemble, COMPONENT, dispose, KIT } from "./harness.ts";

test("the kernel-skipping cheat, past the scan: the build accepts it; replay, leanchecker and the independent kernels each refuse it", () => {
  const assembly = assemble(["bell", "cases/skip-kernel"]);
  const tree = createTree(assembly.transient, COMPONENT);
  try {
    const hermetic = hermeticOf(tree, elanHome());
    const toolchain = checkToolchain("leanprover/lean4:v4.36.0\n", hermetic, tree.root);
    assert.equal(toolchain.check.ok, true, toolchain.check.detail);
    const sysroot = toolchain.sysroot ?? "";
    const scrub = scrubber([{ path: tree.root, word: "<tree>" }, { path: sysroot, word: "<toolchain>" }, { path: homedir(), word: "<home>" }]);

    const kit = readKit(KIT);
    assert.equal(checkKit(kit).ok, true);
    const read = readComponent(assembly.dir, COMPONENT, "proof", tree.snapshot);
    const manifests = manifestCheck(tree.snapshot, "proof");
    const files = snapshotFiles(tree.snapshot, manifests.manifest);
    const modules = componentModules(files, "proof");

    // The scan is the layer this test goes around. It does refuse the file.
    assert.equal(scanCheck(read).ok, false);

    writeBuildTree(tree, COMPONENT, modules, files, read, kit);
    const build = runBuild(tree, hermetic, scrub, modules, kitLibraryModules(kit));
    // No warning, no error: `lake build --wfail` is content with a false theorem.
    assert.equal(build.check.ok, true, build.check.detail);

    assert.notEqual(manifests.manifest, null);
    assert.notEqual(manifests.wrong, null);
    if (manifests.manifest === null || manifests.wrong === null) return;
    const docs = expectedDocStrings(tree.snapshot);
    const request = requestFor("proof", manifests.manifest, manifests.wrong, null, { componentModules: modules, frozenModules: frozenModules(files), docConstants: [...docs.keys()] });
    assert.notEqual(request, null);
    if (request === null) return;
    const audit = runAudit(tree, hermetic, sysroot, kit, build.kitCompiled, request, docs, scrub);
    // The statement is the approved one and no axiom is in sight: every theorem line is ok.
    assert.equal(audit.find((line) => line.id === "audit")?.ok, true);
    assert.match(audit.find((line) => line.id === "obligation:top")?.detail ?? "", /^theorem Verdict\.goals_hold : Spec\.Goals Impl\.handler; axioms: /);
    assert.deepEqual(audit.filter((line) => !line.ok).map((line) => line.id), ["replay"]);
    assert.match(audit.find((line) => line.id === "replay")?.detail ?? "", /^the kernel rejected a declaration: while replaying declaration 'Verdict\.zero_eq_one\._proof_1_1':/);

    const kernel = runKernel(tree, hermetic, sysroot, modules, scrub);
    assert.equal(kernel.ok, false);
    assert.match(kernel.detail, /^Lean's kernel rejected module Verdict: while replaying declaration 'Verdict\.zero_eq_one\._proof_1_1': \(kernel\) application type mismatch/);
    assert.equal(kernel.detail.includes("\n"), false);

    const audited = request.obligations.filter((obligation) => audit.some((line) => line.id === `obligation:${obligation.id}` && line.ok)).map((obligation) => obligation.theorem);
    assert.equal(audited.includes("Verdict.goals_hold"), true);
    const independent = runIndependentKernels(tree, hermetic, sysroot, kit, modules, audited, scrub, process.platform);
    assert.equal(independent.ok, false);
    assert.equal(independent.detail.startsWith(`rejected by: ${PARANOID_KERNELS.join(", ")}; `), true, independent.detail);
    assert.equal(independent.detail.includes(join(tree.root)), false);
  } finally {
    removeTree(tree);
    dispose(assembly);
  }
});

test("a look-alike of a kit constant, past the scan: the auditor fails the theorem at its own line", () => {
  const assembly = assemble(["false-goal", "cases/lookalike-kit"]);
  const tree = createTree(assembly.transient, COMPONENT);
  try {
    const hermetic = hermeticOf(tree, elanHome());
    const toolchain = checkToolchain("leanprover/lean4:v4.36.0\n", hermetic, tree.root);
    const sysroot = toolchain.sysroot ?? "";
    const scrub = scrubber([{ path: tree.root, word: "<tree>" }]);
    const kit = readKit(KIT);
    const read = readComponent(assembly.dir, COMPONENT, "proof", tree.snapshot);
    const manifests = manifestCheck(tree.snapshot, "proof");
    const files = snapshotFiles(tree.snapshot, manifests.manifest);
    const modules = componentModules(files, "proof");

    // The scan refuses a declaration under the kit's name. This test goes around it.
    const scan = scanCheck(read);
    assert.equal(scan.ok, false);
    assert.match(scan.detail, /^Verdict\.lean:8:[0-9]+ reserved-namespace /);

    writeBuildTree(tree, COMPONENT, modules, files, read, kit);
    const build = runBuild(tree, hermetic, scrub, modules, kitLibraryModules(kit));
    assert.equal(build.check.ok, true, build.check.detail);
    // No component module imports the kit, so the kit was not compiled and the name was free.
    assert.deepEqual(build.kitCompiled, []);

    if (manifests.manifest === null || manifests.wrong === null) throw new Error("the fixture's manifest must be readable");
    const docs = expectedDocStrings(tree.snapshot);
    const request = requestFor("proof", manifests.manifest, manifests.wrong, null, { componentModules: modules, frozenModules: frozenModules(files), docConstants: [...docs.keys()] });
    if (request === null) throw new Error("the proof gate always has a request");
    const audit = runAudit(tree, hermetic, sysroot, kit, build.kitCompiled, request, docs, scrub);
    // The auditor failed three lines: two theorems that are simply not there, and the look-alike,
    // refused in the auditor's own words. The gate's own rule about kit statements had nothing left to do.
    assert.equal(audit.find((line) => line.id === "audit")?.detail, "the auditor printed the 22 lines the request calls for and exited 1; 3 lines failed, listed below");
    assert.deepEqual(audit.filter((line) => !line.ok).map((line) => line.id), ["obligation:top", "obligation:goal:2", "obligation:goal-false:2"]);
    assert.equal(audit.find((line) => line.id === "obligation:goal-false:2")?.detail, "its statement names the kit constant Factory.FalseAsWritten, which is declared in Verdict, not in a kit module");
  } finally {
    removeTree(tree);
    dispose(assembly);
  }
});
