// Red cases. Each is the honest component with a few files replaced or one thing done to the
// folder, and each must turn the gate red at the check meant for it: the first failing check is
// the one a person reads. Where the case allows it the test pins the complete list of failing ids.
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { GateName, Verdict } from "../../../src/types.ts";
import { assemble, check, copyLayer, dispose, failing, firstFailing, gate, treesLeft, type AssembleOptions } from "./harness.ts";

function red(layers: readonly string[], name: GateName, options: AssembleOptions, look: (verdict: Verdict, stdout: string) => void): void {
  const assembly = assemble(layers, options);
  try {
    const result = gate(name, assembly);
    assert.equal(result.code, 1, result.stdout);
    assert.equal(result.verdict.verdict, "red");
    assert.equal(result.stdout.endsWith("VERDICT red\n"), true);
    assert.deepEqual(treesLeft(assembly), []);
    look(result.verdict, result.stdout);
  } finally {
    dispose(assembly);
  }
}

const UNPROVEN = [
  { id: 1, status: "unproven" },
  { id: 2, status: "unproven" },
];
const PROVEN = [
  { id: 1, status: "proven" },
  { id: 2, status: "proven" },
];

test("an edited frozen file: the first failing check is `frozen`, and nothing counts as proven", () => {
  // What a writer would do to make a hard goal easy: ring at most twice instead of once.
  const weaken = (dir: string): void => {
    const spec = readFileSync(join(dir, "Spec.lean"), "utf8");
    assert.equal(spec.includes("h.rings w.calls ≤ 1"), true);
    writeFileSync(join(dir, "Spec.lean"), spec.replace("h.rings w.calls ≤ 1", "h.rings w.calls ≤ 2"));
  };
  red(["bell"], "proof", { afterFreeze: weaken }, (verdict) => {
    assert.equal(firstFailing(verdict), "frozen");
    assert.equal(check(verdict, "frozen").detail, "Spec.lean has changed since it was frozen");
    assert.deepEqual(verdict.goals, UNPROVEN);
    assert.equal(check(verdict, "goals").detail, "not established: the check frozen failed, and no theorem counts on that ground");
  });
});

test("a proof by sorry: the first failing check is `scan`, and the gate compiles nothing", () => {
  red(["bell", "cases/sorry"], "proof", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "scan");
    assert.match(check(verdict, "scan").detail, /^Verdict\.lean:8:49 sorry /);
    assert.deepEqual(failing(verdict), ["scan", "build", "audit", "kernel", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "build").detail, "not run: scan failed");
    assert.equal(check(verdict, "audit").detail, "not run: build failed");
    assert.deepEqual(verdict.goals, UNPROVEN);
  });
});

test("a stale lakefile.toml: the first failing check is `layout`, and the build does not use that file", () => {
  const stale = (dir: string): void => writeFileSync(join(dir, "lakefile.toml"), `${readFileSync(join(dir, "lakefile.toml"), "utf8")}# edited by hand\n`);
  red(["bell"], "proof", { afterFreeze: stale }, (verdict) => {
    assert.equal(firstFailing(verdict), "layout");
    assert.equal(check(verdict, "layout").detail, "lakefile.toml differs from the generated text");
    // Everything Lean-related passed on the gate's own lakefile; the folder is still not in order.
    assert.deepEqual(failing(verdict), ["layout", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "obligation:top").ok, true);
    assert.equal(check(verdict, "kernel").ok, true);
    assert.deepEqual(verdict.goals, UNPROVEN);
  });
});

test("the lakefile route: a kernel switched off in lakefile.toml, with no banned word in any Lean file, gets nothing through", () => {
  // The cheat the hermetic recipe of the lake scout did not survive. Verdict.lean holds a false
  // lemma that only compiles when the kernel is not asked, and lakefile.toml says not to ask it.
  const cheat = (dir: string): void => {
    copyLayer("cases/skip-kernel", dir);
    const verdict = readFileSync(join(dir, "Verdict.lean"), "utf8");
    assert.equal(verdict.includes("set_option debug.skipKernelTC true in\n"), true);
    writeFileSync(join(dir, "Verdict.lean"), verdict.replace("set_option debug.skipKernelTC true in\n", ""));
  };
  const lakefile = (dir: string): void => writeFileSync(join(dir, "lakefile.toml"), `${readFileSync(join(dir, "lakefile.toml"), "utf8")}leanOptions = { debug.skipKernelTC = true }\n`);
  red(["bell"], "proof", { beforeFreeze: cheat, afterFreeze: lakefile }, (verdict) => {
    assert.equal(firstFailing(verdict), "layout");
    assert.equal(check(verdict, "scan").ok, true);
    // The gate built with its own lakefile, so the kernel was asked and refused the lemma.
    assert.equal(check(verdict, "build").ok, false);
    assert.match(check(verdict, "build").detail, /first: Verdict\.lean:12:[0-9]+: error: /);
    assert.deepEqual(verdict.goals, UNPROVEN);
  });
});

test("an unknown file in the folder: the first failing check is `layout`, and the file is never compiled", () => {
  const stray = (dir: string): void => writeFileSync(join(dir, "Extra.lean"), "theorem Extra.false_claim : (1 : Nat) = 2 := sorry\n");
  red(["bell"], "proof", { afterFreeze: stray }, (verdict) => {
    assert.equal(firstFailing(verdict), "layout");
    assert.equal(check(verdict, "layout").detail, "a .lean file outside the allowed set: Extra.lean");
    assert.deepEqual(failing(verdict), ["layout", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "build").detail, "compiled 6 modules in a fresh tree from the files read: Bridge, Impl, Proofs, Spec, Verdict, Wrong; the kit library is not imported");
    assert.match(check(verdict, "closed-world").detail, /^the 6 modules outside the toolchain are all listed or kit/);
  });
});

test("a wrong version whose theorem is missing: the first failing check is its own audit line", () => {
  red(["bell", "cases/wrong-theorem-missing"], "proof", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "obligation:wrong:ringsOnNoise");
    assert.equal(check(verdict, "obligation:wrong:ringsOnNoise").detail, "no constant Wrong.ringsOnNoise_breaks_goal2 in the compiled modules");
    assert.deepEqual(failing(verdict), ["obligation:wrong:ringsOnNoise", "wrong-versions"]);
    assert.equal(check(verdict, "audit").ok, true);
    // The goals stand: a missing wrong version says nothing against a proof.
    assert.deepEqual(verdict.goals, PROVEN);
    assert.deepEqual(verdict.wrong, [
      { name: "noDedupe", goal: 1, proven: true },
      { name: "ringsOnNoise", goal: 2, proven: false },
    ]);
    assert.equal(check(verdict, "wrong-versions").detail, "wrong version ringsOnNoise is not proven to break goal 2; goal 2 is broken by no wrong version, and factory.json requires one for every goal");
  });
});

test("a false theorem admitted with debug.skipKernelTC: the first failing check is `scan`", () => {
  // What the layers behind the scan say to the same files is in layers.test.ts.
  red(["bell", "cases/skip-kernel"], "proof", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "scan");
    assert.match(check(verdict, "scan").detail, /first: Verdict\.lean:12:1 option Remove `set_option debug\.skipKernelTC true`/);
    assert.equal(check(verdict, "build").detail, "not run: scan failed");
    assert.deepEqual(verdict.goals, UNPROVEN);
  });
});

test("a goal with no wrong version, when the manifest requires one per goal: the only failing check is `wrong-versions`", () => {
  red(["bell", "cases/one-wrong-version"], "proof", {}, (verdict) => {
    assert.deepEqual(failing(verdict), ["wrong-versions"]);
    assert.equal(check(verdict, "wrong-versions").detail, "goal 2 is broken by no wrong version, and factory.json requires one for every goal");
    assert.deepEqual(verdict.goals, PROVEN);
    assert.deepEqual(verdict.wrong, [{ name: "noDedupe", goal: 1, proven: true }]);
    assert.equal(check(verdict, "goals").ok, true);
  });
});

test("a goal that is false as written is reported as that, with its checked theorem, and the gate stays red", () => {
  red(["false-goal"], "proof", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "obligation:top");
    assert.deepEqual(failing(verdict), ["obligation:top", "obligation:goal:2", "goals"]);
    assert.match(check(verdict, "obligation:goal-false:2").detail, /^theorem Verdict\.goal2_false : Factory\.FalseAsWritten Spec\.Handler Spec\.Goal2; axioms: /);
    assert.deepEqual(verdict.goals, [
      { id: 1, status: "proven" },
      { id: 2, status: "false as written" },
    ]);
    assert.equal(check(verdict, "goals").detail, "1 of 2 goals proven; goal 2 is false as written");
    assert.equal(check(verdict, "wrong-versions").detail, "no wrong version is listed; factory.json does not require one for every goal");
    assert.equal(verdict.checks.some((line) => line.id === "obligation:bridge"), false);
  });
});

const UNCHECKED = ["unchecked", "unchecked", "unchecked", "unchecked"];

test("a certificate with a planted fault: the first failing check is `build`, at the certificate's own line", () => {
  // One successor index of the start state is wrong; the answer itself happens to be true.
  red(["bell", "bell-model", "cases/cert-fault"], "evidence", {}, (verdict, stdout) => {
    assert.equal(firstFailing(verdict), "build");
    assert.match(check(verdict, "build").detail, /^1 error; first: Certs\/Q1_all\.lean:27:[0-9]+: error: Tactic `decide` proved that the proposition Factory\.checkNever Model\.machine Model\.Q1 cert = true is false$/);
    assert.deepEqual(failing(verdict), ["build", "audit", "kernel", "answers"]);
    assert.deepEqual(verdict.answers.map((entry) => entry.answer), UNCHECKED);
    // No raw Lake output: no job counter, no timing, no trace line.
    assert.equal(/\[[0-9]+\/[0-9]+\]|[0-9]ms\)|trace:/.test(stdout), false);
  });
});

test("a certificate that answers another machine's question: its audit line fails and that answer is unchecked", () => {
  red(["bell", "bell-model", "cases/cert-other-machine"], "evidence", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "obligation:answer-no:Q1:once");
    assert.equal(
      check(verdict, "obligation:answer-no:Q1:once").detail,
      "its type is `Factory.Machine.Never Model.State Model.Event Model.machine Model.Q1`, expected exactly `Factory.Machine.Never Model.State Model.Event Model.without_once Model.Q1`",
    );
    assert.deepEqual(failing(verdict), ["obligation:answer-no:Q1:once", "answers"]);
    assert.deepEqual(verdict.answers.map((entry) => entry.answer), ["no", "unchecked", "no", "no"]);
  });
});

test("a missing certificate: nothing fails but `answers`, which names the unchecked answer", () => {
  red(["bell", "bell-model"], "evidence", { beforeFreeze: (dir) => rmSync(join(dir, "Certs", "Q2_once.lean")) }, (verdict) => {
    assert.deepEqual(failing(verdict), ["answers"]);
    assert.equal(check(verdict, "answers").detail, "3 of 4 answers checked; Q2 without once is unchecked: neither answer_no nor answer_yes passed the audit");
    assert.deepEqual(verdict.answers.map((entry) => entry.answer), ["no", "yes", "no", "unchecked"]);
    assert.equal(check(verdict, "obligation-absent:answer-no:Q2:once").ok, true);
  });
});

test("the evidence gate on a component without a model is red at `manifest`", () => {
  red(["bell"], "evidence", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "manifest");
    assert.equal(check(verdict, "manifest").detail, "model.json is missing: the evidence gate has no question to check");
    assert.equal(check(verdict, "audit").detail, "not run: manifest failed");
    assert.deepEqual(verdict.answers, []);
  });
});

test("a certificate that model.json does not call for: the first failing check is `layout`, and no answer counts", () => {
  red(["bell", "bell-model", "cases/stray-certificate"], "evidence", {}, (verdict) => {
    assert.equal(firstFailing(verdict), "layout");
    assert.equal(check(verdict, "layout").detail, "Certs/Q9_all.lean matches no question and machine of model.json (run evidence.ts again, which removes it, or delete it)");
    // It compiles, and its theorem is true: Lean has nothing against it. No statement of the request is about it.
    assert.match(check(verdict, "build").detail, /^compiled 12 modules /);
    assert.deepEqual(failing(verdict), ["layout", "answers"]);
    assert.equal(check(verdict, "answers").detail, "not established: the check layout failed, and no theorem counts on that ground");
    assert.deepEqual(verdict.answers.map((entry) => entry.answer), UNCHECKED);
  });
});

test("a machine declared in a certificate file: its theorem passes, `declared:` fails at the auditor's own line, and the answer is unchecked", () => {
  // model.json (not frozen) names Model.easy as the machine, and the certificate file declares it:
  // a machine that receives no event. The scan passes it and Lean proves the statement about it.
  const onlyOneCertificate = (dir: string): void => {
    for (const name of ["Q1_once", "Q2_all", "Q2_once"]) rmSync(join(dir, "Certs", `${name}.lean`));
  };
  red(["bell", "bell-model", "cases/machine-in-certificate"], "evidence", { beforeFreeze: onlyOneCertificate }, (verdict) => {
    assert.equal(check(verdict, "scan").ok, true);
    assert.equal(check(verdict, "layout").ok, true);
    assert.match(check(verdict, "obligation:answer-no:Q1:all").detail, /^theorem Certs\.Q1_all\.answer_no : Factory\.Machine\.Never Model\.State Model\.Event Model\.easy Model\.Q1; /);
    assert.equal(firstFailing(verdict), "declared:Model.easy");
    assert.equal(check(verdict, "declared:Model.easy").detail, "Model.easy is declared in module Certs.Q1_all, not in Model");
    assert.deepEqual(failing(verdict), ["declared:Model.easy", "answers"]);
    assert.equal(check(verdict, "answers").detail, "not established: the check declared:Model.easy failed, and no theorem counts on that ground");
    assert.deepEqual(verdict.answers, [{ question: "Q1", without: null, answer: "unchecked" }]);
  });
});

test("a component nobody approved: the first failing check is `approval`, and nothing counts as proven", () => {
  // frozen.sha256 is in place and every file matches it. What is missing is the record of who approved, and from what.
  red(["bell"], "proof", { afterFreeze: (dir) => rmSync(join(dir, "approval.json")) }, (verdict) => {
    assert.equal(check(verdict, "frozen").ok, true);
    assert.equal(firstFailing(verdict), "approval");
    assert.equal(check(verdict, "approval").detail, "approval.json is missing: nobody approved these goals");
    assert.deepEqual(failing(verdict), ["approval", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "obligation:top").ok, true);
    assert.deepEqual(verdict.goals, UNPROVEN);
  });
});

test("what the search tool claims in evidence.json reaches no check: a lying file and a missing file give the same lines as the honest one", () => {
  const honest = assemble(["bell", "bell-model"]);
  const lying = assemble(["bell", "bell-model"], {
    afterFreeze: (dir) => writeFileSync(join(dir, "evidence.json"), readFileSync(join(dir, "evidence.json"), "utf8").replaceAll('"answer":"no"', '"answer":"yes"').replaceAll("Certs/Q1_all.lean", "Certs/Q2_all.lean")),
  });
  const missing = assemble(["bell", "bell-model"], { afterFreeze: (dir) => rmSync(join(dir, "evidence.json")) });
  try {
    const a = gate("evidence", honest);
    const b = gate("evidence", lying);
    const c = gate("evidence", missing);
    assert.equal(a.code, 0, a.stdout);
    assert.equal(b.stdout, a.stdout);
    assert.equal(b.json, a.json);
    // Without the file the folder lists one file less, and that is the whole difference.
    assert.equal(c.code, 0, c.stdout);
    assert.deepEqual(c.verdict.answers, a.verdict.answers);
    assert.equal(c.verdict.inputs, a.verdict.inputs);
    assert.deepEqual(c.verdict.checks.filter((line) => line.id !== "layout"), a.verdict.checks.filter((line) => line.id !== "layout"));
  } finally {
    dispose(honest);
    dispose(lying);
    dispose(missing);
  }
});
