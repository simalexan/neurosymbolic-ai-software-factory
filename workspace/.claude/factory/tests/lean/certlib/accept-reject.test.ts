// Lean accepts honest evidence for a small machine and refuses each planted fault.
// Soundness is proven in the library, so no test is needed to believe an accepted answer. These
// tests look at the other direction: wrong evidence is refused even where the answer happens to
// be true, which is how a bug in a search tool shows.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ALLOWED_AXIOMS, answerType, assertAnswer, auditConstants, auditPrefixes } from "./audit.ts";
import { buildModules, copyFixtures, createBuildTree, describeRun, exitStatus, FIXTURES_DIR, leanErrors, removeBuildTree, stdoutOf } from "./hermetic.ts";
import type { BuildTree } from "./hermetic.ts";

const ACCEPTED = ["Certs.Q1_all", "Certs.Q1_once", "Certs.Q2_all", "Planted", "Shapes", "Split", "FalseGoal"];
const LOADED = ["Factory", "Model", ...ACCEPTED];

/** Each planted fault and the theorem whose `decide +kernel` must fail. */
const FAULTS: readonly { readonly name: string; readonly claim: string; readonly what: string }[] = [
  { name: "MissingState", claim: "cert_ok", what: "a reachable state left off the list" },
  { name: "WrongSuccessor", claim: "cert_ok", what: "a wrong successor index" },
  { name: "ShortRow", claim: "cert_ok", what: "a row with a successor missing" },
  { name: "BadStateListed", claim: "cert_ok", what: "a bad state on the list" },
  { name: "WrongStart", claim: "cert_ok", what: "a wrong start state" },
  { name: "WrongStep", claim: "trace_ok", what: "a trace with a wrong step" },
  { name: "NotBadAtEnd", claim: "trace_ok", what: "a trace that does not end in a bad state" },
  { name: "EventNotListed", claim: "trace_ok", what: "a trace with an event the machine does not list" },
];

/** Forms the README says do not work, each with the complaint Lean must make. */
const UNSUPPORTED: readonly { readonly name: string; readonly what: string; readonly message: RegExp }[] = [
  { name: "PlainDef", what: "a predicate written as a plain def without an instance", message: /^failed to synthesize instance of type class\n {2}DecidablePred Twice/ },
  { name: "MatchProp", what: "a predicate written as a match that returns a Prop", message: /^failed to synthesize instance of type class\n {2}DecidablePred Twice/ },
  { name: "TypeZero", what: "a false-as-written statement over Type applied to a handler that carries its state type", message: /^Application type mismatch: The argument\n {2}FalseGoal\.Handler\nhas type\n {2}Type 1\n/ },
];

function lineOf(relPath: string, startsWith: string): number {
  const lines = readFileSync(join(FIXTURES_DIR, relPath), "utf8").split("\n");
  const index = lines.findIndex((line) => line.startsWith(startsWith));
  assert.notEqual(index, -1, `${relPath} has no line starting with ${startsWith}`);
  return index + 1;
}

function pi(binder: "default" | "implicit", domain: string, body: string): string {
  return `(pi Lean.BinderInfo.${binder} ${domain} ${body})`;
}

const TYPE = "(sort 1)";
const PROP = "(sort 0)";

/** `{σ ε : Type} → Machine σ ε → (σ → Prop) → Prop`, the type of both statements. */
const STATEMENT_TYPE = pi("implicit", TYPE, pi("implicit", TYPE, pi("default", "(app (app (const Factory.Machine []) (bvar 1)) (bvar 0))", pi("default", pi("default", "(bvar 2)", PROP), PROP))));

describe("certificates for a small machine", () => {
  let tree: BuildTree;

  before(() => {
    tree = createBuildTree(["Model", "Planted", "Shapes", "Split", "FalseGoal", "Certs.+", "Faults.+", "Unsupported.+"]);
    copyFixtures(tree);
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the library, the honest certificates and the planted-evidence module build without a warning", () => {
    const result = buildModules(tree, LOADED);
    assert.equal(exitStatus(result), 0, describeRun(result));
    assert.equal(/^warning: .*\.lean:/m.test(stdoutOf(result)), false, describeRun(result));
  });

  for (const fault of FAULTS) {
    test(`Lean rejects ${fault.what}`, () => {
      const file = `Faults/${fault.name}.lean`;
      const result = buildModules(tree, [`Faults.${fault.name}`]);
      assert.equal(exitStatus(result), 1, describeRun(result));
      const errors = leanErrors(stdoutOf(result));
      assert.equal(errors.length, 1, describeRun(result));
      const error = errors[0];
      assert.equal(error?.file, file);
      assert.equal(error?.line, lineOf(file, `theorem ${fault.claim} :`));
      assert.match(error?.message ?? "", /^Tactic `decide` proved that the proposition\n {2}Factory\.check(Never|Sometimes) .* = true\nis false$/);
      assert.equal(existsSync(join(tree.work, ".lake", "build", "lib", "lean", "Faults", `${fault.name}.olean`)), false, "a refused module must leave nothing compiled");
    });
  }

  for (const form of UNSUPPORTED) {
    test(`Lean refuses ${form.what}`, () => {
      const result = buildModules(tree, [`Unsupported.${form.name}`]);
      assert.equal(exitStatus(result), 1, describeRun(result));
      const errors = leanErrors(stdoutOf(result));
      assert.equal(errors.length > 0, true, describeRun(result));
      for (const error of errors) {
        assert.equal(error.file, `Unsupported/${form.name}.lean`);
        assert.match(error.message, form.message);
      }
    });
  }

  test("the accepted answers have exactly the expected types and rest on standard axioms only", () => {
    const names = ["Certs.Q1_all.answer_no", "Certs.Q1_once.answer_yes", "Certs.Q2_all.answer_no", "Split.q1", "Split.q2", "Shapes.lambda_never"];
    const [q1, q1once, q2, split1, split2, lambda] = auditConstants(tree, LOADED, names);
    assert.ok(q1 && q1once && q2 && split1 && split2 && lambda);
    const never = (bad: string): string => answerType("Never", "Model.State", "Model.Event", "Model.machine", bad);
    assertAnswer(q1, never("Model.Q1"));
    assertAnswer(q1once, answerType("Sometimes", "Model.State", "Model.Event", "Model.without_once", "Model.Q1"));
    assertAnswer(q2, never("Model.Q2"));
    assertAnswer(split1, never("Model.Q1"));
    assertAnswer(split2, never("Model.Q2"));
    assertAnswer(lambda, never("Shapes.Lambda"));
    // The answers in the fixed shapes need no axiom at all; if that changes, look before accepting it.
    for (const report of [q1, q1once, q2]) assert.deepEqual(report.axioms, [], report.name);
  });

  test("a goal can be stated false as written for a handler that carries its state type", () => {
    const [report] = auditConstants(tree, LOADED, ["FalseGoal.goal1_false"]);
    assert.ok(report);
    assertAnswer(report, "(app (app (const Factory.FalseAsWritten []) (const FalseGoal.Handler [])) (const FalseGoal.Goal1 []))");
    assert.deepEqual(report.axioms, []);
  });

  test("the type comparison tells a right answer from a near miss", () => {
    const [q1] = auditConstants(tree, LOADED, ["Certs.Q1_all.answer_no"]);
    assert.ok(q1);
    const nearMisses = [
      answerType("Never", "Model.State", "Model.Event", "Model.machine", "Model.Q2"),
      answerType("Never", "Model.State", "Model.Event", "Model.without_once", "Model.Q1"),
      answerType("Sometimes", "Model.State", "Model.Event", "Model.machine", "Model.Q1"),
    ];
    for (const wrong of nearMisses) assert.throws(() => assertAnswer(q1, wrong), assert.AssertionError);
    const [absent] = auditConstants(tree, LOADED, ["Faults.WrongStart.answer_no"]);
    assert.equal(absent?.found, false);
  });

  test("the pinned names exist with the pinned shapes and no level parameters", () => {
    const names = ["Factory.Machine", "Factory.Machine.init", "Factory.Machine.step", "Factory.Machine.events", "Factory.Machine.run", "Factory.Machine.Never", "Factory.Machine.Sometimes", "Factory.FalseAsWritten"];
    const reports = auditConstants(tree, LOADED, names);
    assert.deepEqual(reports.map((r) => [r.name, r.found, r.levelParams]), names.map((n) => [n, true, []]));
    const byName = new Map(reports.map((r) => [r.name, r]));
    assert.equal(byName.get("Factory.Machine")?.kind, "inductive");
    assert.equal(byName.get("Factory.Machine")?.type, pi("default", TYPE, pi("default", TYPE, TYPE)));
    for (const statement of ["Factory.Machine.Never", "Factory.Machine.Sometimes"]) {
      assert.equal(byName.get(statement)?.kind, "def");
      assert.equal(byName.get(statement)?.type, STATEMENT_TYPE);
      assert.deepEqual(byName.get(statement)?.axioms, []);
    }
    // Type 1, not Type: an implementation type that carries its own state type lives there.
    assert.equal(byName.get("Factory.FalseAsWritten")?.type, pi("default", "(sort 2)", pi("default", pi("default", "(bvar 0)", PROP), PROP)));
    assert.deepEqual(byName.get("Factory.FalseAsWritten")?.axioms, []);
  });

  test("every soundness theorem is a theorem that rests on no axiom", () => {
    const names = ["Factory.never_of_checkNever", "Factory.sometimes_of_checkSometimes", "Factory.never_of_checkClosed", "Factory.checkNever_of_rows", "Factory.checkRows_node", "Factory.Machine.never_of_invariant", "Factory.Machine.Never.all_lists"];
    for (const report of auditConstants(tree, LOADED, names)) {
      assert.equal(report.found, true, report.name);
      assert.equal(report.kind, "theorem", report.name);
      assert.deepEqual(report.levelParams, [], report.name);
      assert.deepEqual(report.axioms, [], report.name);
      assert.deepEqual(report.missing, [], report.name);
    }
  });

  test("nothing declared in the library or in the certificates rests on a non-standard axiom", () => {
    const [library, certs] = auditPrefixes(tree, LOADED, ["Factory", "Certs"]);
    assert.ok(library && certs);
    assert.deepEqual(library.modules, ["Factory", "Factory.Basic", "Factory.CheckClosed", "Factory.CheckNever", "Factory.CheckSometimes", "Factory.Histories", "Factory.Rows", "Factory.Statements", "Factory.Tree"]);
    assert.equal(library.constants > 100, true);
    for (const report of [library, certs]) {
      assert.deepEqual(report.missing, []);
      for (const axiom of report.axioms) assert.equal(ALLOWED_AXIOMS.includes(axiom), true, `${report.prefix} rests on ${axiom}`);
    }
  });
});
