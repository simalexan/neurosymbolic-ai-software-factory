// Every shortcut the auditor exists to catch, one fixture each. A fixture is the honest component
// with a few files replaced, built in its own fresh folder. Each must fail on the check meant for
// it, and the test pins the whole set of failing ids, so a check that starts to fail for another
// reason (or stops failing) shows up here.
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { audit, buildFixture, check, closeWorkspace, failing, lineIds, openWorkspace, requestOf } from "./harness.ts";
import type { AuditRequest, Workspace } from "./harness.ts";

interface Cheat {
  /** The fixture folder laid over the honest component. */
  readonly fixture: string;
  readonly what: string;
  /** Exactly the ids that must fail, sorted. */
  readonly fails: readonly string[];
  /** The intended check and what its detail must say. */
  readonly intended: string;
  readonly detail: RegExp;
}

const cheats: readonly Cheat[] = [
  {
    fixture: "sorry",
    what: "a proof by sorry, with the warning switched off so the build stays green",
    fails: ["obligation:goal:1", "obligation:goal:2", "obligation:top"],
    intended: "obligation:top",
    detail: /^it rests on axioms outside the allow-list: sorryAx$/,
  },
  {
    fixture: "native-decide",
    what: "native_decide",
    fails: ["flags", "obligation:goal:1", "obligation:goal:2", "obligation:top"],
    intended: "obligation:top",
    detail: /^it rests on axioms outside the allow-list: Proofs\.sub2\._native\.native_decide\.ax_1_1, /,
  },
  {
    fixture: "user-axiom",
    what: "a user axiom",
    fails: ["flags", "obligation:goal:1", "obligation:goal:2", "obligation:top"],
    intended: "obligation:top",
    detail: /^it rests on axioms outside the allow-list: Proofs\.trust_me$/,
  },
  {
    fixture: "weaker-statement",
    what: "a weaker statement under the approved name",
    fails: ["obligation:top"],
    intended: "obligation:top",
    detail: /^its type is `Or \(Spec\.Goals Impl\.handler\) True`, expected exactly `Spec\.Goals Impl\.handler`$/,
  },
  {
    fixture: "lookalike",
    what: "a look-alike constant",
    fails: ["obligation:top"],
    intended: "obligation:top",
    detail: /^its type is `Spec\.Goals' Impl\.handler`, expected exactly `Spec\.Goals Impl\.handler`$/,
  },
  {
    fixture: "namespace-shadow",
    what: "namespace shadowing: the text reads Spec.Goals, the term is Verdict.Spec.Goals",
    fails: ["obligation:top"],
    intended: "obligation:top",
    detail: /^its type is `Verdict\.Spec\.Goals Impl\.handler`, expected exactly `Spec\.Goals Impl\.handler`$/,
  },
  {
    fixture: "skip-kernel",
    what: "a false theorem admitted with debug.skipKernelTC: right type, no axiom, only replay objects",
    fails: ["replay"],
    intended: "replay",
    detail: /^the kernel rejected a declaration: while replaying declaration 'Verdict\.zero_eq_one\._proof_1_1':\n\(kernel\) /,
  },
  {
    fixture: "unlisted-module",
    what: "a module the request does not list",
    fails: ["closed-world", "imports"],
    intended: "closed-world",
    detail: /^loaded but not listed in componentModules: Extra$/,
  },
  {
    fixture: "imports-lean",
    what: "a written module that imports the elaborator",
    fails: ["imports"],
    intended: "imports",
    detail: /^modules that are neither component, kit nor Init\/Std were loaded: Lean, Lean\./,
  },
  {
    fixture: "bridge-imports-impl",
    what: "a Bridge module that imports Impl",
    fails: ["imports"],
    intended: "imports",
    detail: /^module Bridge may import only Spec but reaches Impl$/,
  },
  {
    fixture: "unsafe-def",
    what: "an unsafe definition",
    fails: ["flags"],
    intended: "flags",
    detail: /^Impl\.peek \[unsafe\]$/,
  },
  {
    fixture: "implemented-by",
    what: "implemented_by: the code that runs is not the code that was proven",
    fails: ["flags", "tables"],
    intended: "flags",
    detail: /^Impl\.stepProven \[implemented_by Impl\.stepFast\]$/,
  },
  {
    fixture: "reserved-helper-name",
    what: "a hand-written f._unsafe_rec, which the compiler runs in place of f",
    fails: ["flags"],
    intended: "flags",
    detail: /^Impl\.stepProven\._unsafe_rec \[named like a compiler helper\]$/,
  },
  {
    fixture: "forged-ctor-index",
    what: "a hand-written ctorIdx pair that only has the names of Lean's helpers",
    fails: ["flags", "tables"],
    intended: "flags",
    detail: /^Impl\.Mode\.ctorIdx \[implemented_by Impl\.Mode\.ctorIdx\._impl\], Impl\.Mode\.ctorIdx\._impl \[unsafe\]$/,
  },
  {
    fixture: "macro",
    what: "a macro in a written module",
    fails: ["tables"],
    intended: "tables",
    detail: /Proofs: Lean\.Elab\.macroAttribute \(1 entries\) is not on the allow-list/,
  },
  {
    fixture: "notation",
    what: "a notation in a written module, even a local one",
    fails: ["tables"],
    intended: "tables",
    detail: /^Wrong: Lean\.Parser\.parserExtension \(1 entries\) is not on the allow-list/,
  },
  {
    fixture: "noncomputable-impl",
    what: "a noncomputable definition outside the certificate modules",
    fails: ["tables"],
    intended: "tables",
    detail: /^Impl: Lean\.noncomputableExt \(1 entries\) is allowed in certificate modules only$/,
  },
  {
    fixture: "missing-theorem",
    what: "a missing theorem",
    fails: ["obligation:goal:2"],
    intended: "obligation:goal:2",
    detail: /^no constant Verdict\.goal2 in the compiled modules$/,
  },
  {
    fixture: "wrong-version-type",
    what: "a wrong-version theorem of the wrong type",
    fails: ["obligation:wrong:noDedupe"],
    intended: "obligation:wrong:noDedupe",
    detail: /^its type is `\(Spec\.Goal1 Wrong\.noDedupe\) -> False`, expected exactly `Not \(Spec\.Goal1 Wrong\.noDedupe\)`$/,
  },
  {
    fixture: "not-conjunction",
    what: "a Goals constant that is not the conjunction of the parts, in order",
    fails: ["conjunction"],
    intended: "conjunction",
    detail: /^Spec\.Goals is not the conjunction of its parts: its body is `And \(Spec\.Goal2 #0\) \(Spec\.Goal1 #0\)`/,
  },
];

let ws: Workspace;

before(() => {
  ws = openWorkspace();
});

after(() => {
  closeWorkspace(ws);
});

for (const cheat of cheats) {
  test(`${cheat.fixture}: ${cheat.what}`, () => {
    const dir = buildFixture(ws, cheat.fixture, ["honest", cheat.fixture]);
    const run = audit(ws, dir, requestOf("honest"));
    assert.equal(run.status, 1, run.stdout);
    assert.deepEqual(failing(run), cheat.fails);
    assert.match(check(run, cheat.intended).detail, cheat.detail);
  });
}

test("spec-namespace-extended: a constant added to namespace Spec from a written module", () => {
  const honest = requestOf("honest");
  const request: AuditRequest = {
    ...honest,
    obligations: [
      ...honest.obligations,
      { id: "goal:3", theorem: "Verdict.goal3", type: { app: ["Spec.Goal3", "Impl.handler"] } },
    ],
    specConstants: [...(honest.specConstants ?? []), "Spec.Goal3"],
  };
  const dir = buildFixture(ws, "spec-namespace-extended", ["honest", "spec-namespace-extended"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  // The theorem about the planted goal is a perfectly good theorem; only its statement's home is wrong.
  assert.equal(check(run, "obligation:goal:3").ok, true);
  assert.deepEqual(failing(run), ["spec:Spec.Goal3"]);
  assert.equal(check(run, "spec:Spec.Goal3").detail, "Spec.Goal3 is declared in module Impl, not in a frozen module");
});

test("lookalike: a request fooled into naming the look-alike still fails, on the spec check", () => {
  const honest = requestOf("honest");
  const request: AuditRequest = {
    ...honest,
    obligations: honest.obligations.map((o) =>
      o.id === "top" ? { ...o, type: { app: ["Spec.Goals'", "Impl.handler"] } } : o,
    ),
    specConstants: [...(honest.specConstants ?? []), "Spec.Goals'"],
  };
  const dir = buildFixture(ws, "lookalike-fooled", ["honest", "lookalike"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.equal(check(run, "obligation:top").ok, true);
  assert.deepEqual(failing(run), ["spec:Spec.Goals'"]);
  assert.equal(check(run, "spec:Spec.Goals'").detail, "Spec.Goals' is declared in module Verdict, not in a frozen module");
});

test("lookalike-kit: a constant under the kit's name, declared in a proof file, fails the theorem that names it", () => {
  const honest = requestOf("honest");
  const request: AuditRequest = {
    ...honest,
    obligations: [
      ...honest.obligations,
      { id: "goal-false:2", theorem: "Verdict.goal2_false", optional: true, type: { app: ["Factory.FalseAsWritten", "Spec.Handler", "Spec.Goal2"] } },
    ],
  };
  const dir = buildFixture(ws, "lookalike-kit", ["honest", "lookalike-kit"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  // The statement compares equal, name for name; no kit module is loaded, so the name is the file's own.
  assert.match(check(run, "load").detail, / 0 kit, /);
  assert.deepEqual(failing(run), ["obligation:goal-false:2"]);
  assert.equal(check(run, "obligation:goal-false:2").detail, "its statement names the kit constant Factory.FalseAsWritten, which is declared in Verdict, not in a kit module");
});

test("prelude-lookalikes: with no Init in reach, a home-made Not, And and propext each fail the line that would rest on them", () => {
  const request = requestOf("prelude-lookalikes");
  const dir = buildFixture(ws, "prelude-lookalikes", ["prelude-lookalikes"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(run.checks.map((c) => c.id), lineIds(request));
  // No toolchain module is loaded at all: every name in this environment is the component's.
  assert.match(check(run, "load").detail, /^1 modules loaded as data: 1 frozen, 0 written or generated, 0 kit, 0 toolchain, 0 unlisted; /);
  assert.deepEqual(failing(run), ["conjunction", "obligation:anything", "obligation:neg"]);
  assert.equal(check(run, "obligation:neg").detail, "its statement is a negation, and Not is declared in Bare, not in the toolchain");
  assert.equal(check(run, "conjunction").detail, "the conjunction is built with And, and And is declared in Bare, not in the toolchain");
  assert.equal(check(run, "obligation:anything").detail, "it rests on axioms that carry an allowed name but are not declared in the toolchain: propext");
  // A statement that names neither is still judged on its own: this one is what it says.
  assert.equal(check(run, "obligation:both").ok, true);
});

test("machine-in-certificate: a machine declared in a certificate file fails the declared-in requirement, whatever its theorem says", () => {
  const base = requestOf("certificates");
  const about = ["Model.State", "Model.Event", "Model.easy", "Model.Q1"];
  const request: AuditRequest = {
    ...base,
    obligations: [
      ...base.obligations.filter((o) => !o.id.startsWith("answer:Q1:dedupe")),
      { id: "answer:Q1:dedupe:no", theorem: "Certs.Q1_dedupe.answer_no", optional: true, type: { app: ["Factory.Machine.Never", ...about] } },
    ],
    declaredIn: ["Model.State", "Model.Event", "Model.machine", "Model.easy", "Model.Q1"].map((constant) => ({ constant, module: "Model" })),
  };
  const dir = buildFixture(ws, "machine-in-certificate", ["honest", "certificates", "machine-in-certificate"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(run.checks.map((c) => c.id), lineIds(request, ["answer:Q1:all:yes"]));
  // The theorem is a good theorem about the machine the request names. Where that machine is written is the fault.
  assert.equal(check(run, "obligation:answer:Q1:dedupe:no").ok, true);
  assert.deepEqual(failing(run), ["declared:Model.easy"]);
  assert.equal(check(run, "declared:Model.easy").detail, "Model.easy is declared in module Certs.Q1_dedupe, not in Model");
  assert.equal(check(run, "declared:Model.machine").detail, "declared in Model");
});

test("an obligation that names its module: the theorem must be declared in exactly that module", () => {
  const base = requestOf("certificates");
  const placed = (own: (theorem: string) => string): AuditRequest => ({ ...base, obligations: base.obligations.map((o) => ({ ...o, module: own(o.theorem) })) });
  const dir = buildFixture(ws, "obligation-module", ["honest", "certificates"]);
  // Each theorem in the module its name says: every line is as without the key.
  const home = audit(ws, dir, placed((theorem) => theorem.split(".").slice(0, -1).join(".")));
  assert.equal(home.status, 0, home.stdout);
  assert.equal(check(home, "obligation:answer:Q1:all:no").ok, true);
  // The request places the full machine's answer in the dedupe certificate: the theorem is good, its place is not.
  const elsewhere = audit(ws, dir, placed((theorem) => (theorem === "Certs.Q1_all.answer_no" ? "Certs.Q1_dedupe" : theorem.split(".").slice(0, -1).join("."))));
  assert.equal(elsewhere.status, 1, elsewhere.stdout);
  assert.deepEqual(failing(elsewhere), ["obligation:answer:Q1:all:no"]);
  assert.equal(check(elsewhere, "obligation:answer:Q1:all:no").detail, "Certs.Q1_all.answer_no is declared in Certs.Q1_all, not in its own module Certs.Q1_dedupe");
});

test("a declared-in requirement fails for a constant that is not there and for a module that was not compiled", () => {
  const base = requestOf("certificates");
  const request: AuditRequest = {
    ...base,
    declaredIn: [
      { constant: "Model.machine", module: "Model" },
      { constant: "Model.missing", module: "Model" },
      { constant: "Model.State", module: "Models" },
      { constant: "Nat.succ", module: "Model" },
    ],
  };
  const dir = buildFixture(ws, "declared-in", ["honest", "certificates"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(failing(run), ["declared:Model.State", "declared:Model.missing", "declared:Nat.succ"]);
  assert.equal(check(run, "declared:Model.missing").detail, "no constant Model.missing in the compiled modules");
  assert.equal(check(run, "declared:Model.State").detail, "Model.State is declared in module Model, not in Models");
  assert.equal(check(run, "declared:Nat.succ").detail, "Nat.succ is declared in module Init.Prelude, not in Model");
});

test("an optional obligation that is present is checked in full", () => {
  const honest = requestOf("honest");
  const request: AuditRequest = {
    ...honest,
    obligations: honest.obligations.map((o) => (o.id === "top" ? { ...o, optional: true } : o)),
  };
  const dir = buildFixture(ws, "weaker-optional", ["honest", "weaker-statement"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(failing(run), ["obligation:top"]);
});

test("a spec constant whose meaning leans on a written module fails the spec check", () => {
  const honest = requestOf("honest");
  // Impl.handler is not a statement at all; listing it shows what the closure rule looks at.
  const request: AuditRequest = { ...honest, specConstants: ["Spec.Goals", "Impl.handler"] };
  const dir = buildFixture(ws, "honest-spec", ["honest"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(failing(run), ["spec:Impl.handler"]);
});

test("a module compiled with the module system is not covered by the tables check, and says so", () => {
  const honest = requestOf("honest");
  const request: AuditRequest = { ...honest, componentModules: [...honest.componentModules, "Aside"] };
  const dir = buildFixture(ws, "module-system", ["honest", "module-system"]);
  const run = audit(ws, dir, request);
  assert.equal(run.status, 1, run.stdout);
  assert.deepEqual(failing(run), ["tables"]);
  assert.equal(check(run, "tables").detail, "Aside: compiled with the module system, which this check does not cover");
});

test("initializer: the build runs a component's initializer, the auditor never does", () => {
  const dir = buildFixture(ws, "initializer", ["honest", "initializer"]);
  const trace = join(dir, "initializer-ran.txt");
  // The fixture is live: compiling the modules that import Impl ran its initializer.
  assert.equal(existsSync(trace), true);
  rmSync(trace);
  const run = audit(ws, dir, requestOf("honest"));
  assert.equal(run.status, 1, run.stdout);
  assert.equal(existsSync(trace), false);
  assert.deepEqual(failing(run), ["flags", "tables"]);
  assert.match(check(run, "tables").detail, /^Impl: Lean\.regularInitAttr \(1 entries\) is not on the allow-list$/);
  assert.match(check(run, "flags").detail, / \[initializer\]$/);
});
