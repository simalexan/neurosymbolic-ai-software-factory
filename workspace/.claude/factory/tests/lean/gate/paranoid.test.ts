// One paranoid run of the honest component: the gate's own export, re-checked by the kernels the
// toolchain ships besides Lean's own. And a changed kit: the gate vouches for no kit but the frozen one.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { KIT_RECORD, listKitFiles } from "../../../src/gate/kit-files.ts";
import { NO_SANDBOX_FLAG } from "../../../src/gate/kernel-independent.ts";
import { defaultPaths, runGate } from "../../../src/gate/run-gate.ts";
import { assemble, check, COMPONENT, dispose, failing, firstFailing, gate, KIT, treesLeft } from "./harness.ts";

test("the honest component is green at the paranoid level, and the check says how the kernels were run", () => {
  const assembly = assemble(["bell"]);
  try {
    const result = gate("proof", assembly, ["--paranoid"]);
    assert.equal(result.code, 0, result.stdout);
    const { verdict } = result;
    assert.equal(verdict.verdict, "green");
    assert.equal(verdict.level, "paranoid");
    const line = check(verdict, "kernel-independent");
    assert.equal(line.ok, true);
    assert.match(line.detail, /^the gate exported the 6 component modules with everything they depend on \([0-9]+ declaration records, axioms Quot\.sound, propext\); it holds all 6 audited theorems; accepted by Lean default, Lean paranoid, con-leche, con-ron, lean4lean, nanoda; /);
    if (process.platform === "linux") {
      assert.equal(line.detail.endsWith("run inside Lake's bubblewrap sandbox"), true);
    } else {
      // Quoted by reports: on this machine the independent kernels had no sandbox.
      assert.equal(line.detail.endsWith(`run with ${NO_SANDBOX_FLAG}: Lake's sandbox needs Linux bubblewrap, so on this machine the checkers ran without one`), true);
    }
    assert.equal(line.detail.includes(assembly.root), false);
    assert.deepEqual(treesLeft(assembly), []);
  } finally {
    dispose(assembly);
  }
});

test("planted: one changed byte in the kit library turns the gate red at `kit`, and nothing is compiled against it", () => {
  const assembly = assemble(["bell"]);
  try {
    // A copy of the kit's frozen files with its record, then a definition of the library quietly changed.
    const kit = join(assembly.root, "kit");
    for (const path of [...listKitFiles(KIT), KIT_RECORD]) {
      mkdirSync(dirname(join(kit, path)), { recursive: true });
      cpSync(join(KIT, path), join(kit, path));
    }
    const statements = join(kit, "lean", "Factory", "Statements.lean");
    const text = readFileSync(statements, "utf8");
    assert.equal(text.includes("¬ bad (M.run M.init es)"), true);
    writeFileSync(statements, text.replace("¬ bad (M.run M.init es)", "True"));

    const paths = { ...defaultPaths(assembly.componentsDir), kit, transient: assembly.transient };
    const { verdict } = runGate({ gate: "proof", component: COMPONENT, paranoid: false, keep: false }, paths);
    assert.equal(verdict.verdict, "red");
    assert.equal(firstFailing(verdict), "kit");
    assert.equal(check(verdict, "kit").detail, "lean/Factory/Statements.lean has changed since the kit was frozen");
    assert.deepEqual(failing(verdict), ["kit", "build", "audit", "kernel", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "build").detail, "not run: kit failed");
    assert.deepEqual(treesLeft(assembly), []);
  } finally {
    dispose(assembly);
  }
});
