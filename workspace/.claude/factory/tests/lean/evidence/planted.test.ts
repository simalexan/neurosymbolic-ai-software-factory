// FACTORY.md, step 11: a bug planted in the search still claims its answer, and Lean rejects it.
//
// Each test breaks the tool in one way, lets it reach an answer, goes around the tool's own check
// and writes the certificate. Lean has to refuse the file at the check theorem. The last test is
// the one the tool cannot catch by itself: its copy of the machine differs from Lean's on one
// transition, its own check passes, and only Lean sees it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { claim, leanRows, leanSteps, machinesOf, type Machine } from "../../../src/evidence/claim.ts";
import { noFile, yesFile } from "../../../src/evidence/emit.ts";
import type { Model } from "../../../src/evidence/model.ts";
import { decide, explore, type Row } from "../../../src/evidence/search.ts";
import { checkRows, checkSteps } from "../../../src/evidence/self-check.ts";
import order, { type Event, type State } from "../../evidence/fixtures/order/tools/model.ts";
import { badOf, exploreSkipping, FIXTURES, fixtureModelFile } from "../../evidence/helpers.ts";
import { buildModules, createBuildTree, describeRun, exitStatus, leanErrors, removeBuildTree, writeSource, type BuildTree } from "./hermetic.ts";

const MODEL_FILE = fixtureModelFile("order");

function machine(without: string | null): Machine {
  const found = machinesOf(MODEL_FILE).find((candidate) => candidate.without === without);
  assert.ok(found);
  return found;
}

function names(question: string, without: string | null): { module: string; state: string; event: string; machine: string; bad: string } {
  return { module: `Certs.${question}_${without ?? "all"}`, state: MODEL_FILE.state, event: MODEL_FILE.event, machine: machine(without).name, bad: `Model.${question}` };
}

function rowsOf(model: Model<State, Event>, off: readonly string[], question: string): readonly Row<State>[] {
  const finding = decide(explore(model, off), badOf(model, question));
  assert.equal(finding.answer, "no");
  return finding.answer === "no" ? finding.rows : [];
}

describe("planted bugs in the search tool", () => {
  let tree: BuildTree;

  /** Writes a certificate, builds it, and requires Lean to refuse it at the named theorem and leave nothing compiled. */
  function assertRejected(question: string, without: string | null, text: string, claimName: "cert_ok" | "trace_ok"): void {
    const stem = `${question}_${without ?? "all"}`;
    const file = `Certs/${stem}.lean`;
    writeSource(tree, file, text);
    const result = buildModules(tree, [`Certs.${stem}`]);
    assert.equal(exitStatus(result), 1, describeRun(result));
    const errors = leanErrors(result);
    assert.equal(errors.length, 1, describeRun(result));
    assert.equal(errors[0]?.file, file);
    assert.equal(errors[0]?.line, text.split("\n").findIndex((line) => line.startsWith(`theorem ${claimName} :`)) + 1);
    assert.match(errors[0]?.message ?? "", /^Tactic `decide` proved that the proposition\n {2}Factory\.check(Never|Sometimes) .* = true\nis false$/);
    assert.equal(existsSync(join(tree.work, ".lake", "build", "lib", "lean", "Certs", `${stem}.olean`)), false, "a refused certificate must leave nothing compiled");
  }

  function assertAccepted(question: string, without: string | null, text: string): void {
    const stem = `${question}_${without ?? "all"}`;
    writeSource(tree, `Certs/${stem}.lean`, text);
    const result = buildModules(tree, [`Certs.${stem}`]);
    assert.equal(exitStatus(result), 0, describeRun(result));
  }

  before(() => {
    tree = createBuildTree();
    writeSource(tree, "Model.lean", readFileSync(join(FIXTURES, "order", "Model.lean"), "utf8"));
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("control: in this tree Lean accepts the honest certificates, a \"no\" and a \"yes\"", () => {
    // Module names no planted test uses, so a refused module below cannot lean on something compiled here.
    const no = claim(MODEL_FILE, order, machine("paidFirst"), explore(order, ["paidFirst"]), "Q2");
    const yes = claim(MODEL_FILE, order, machine(null), explore(order, []), "Q3");
    assert.equal(no.ok && no.claim.answer.answer, "no");
    assert.equal(yes.ok && yes.claim.answer.answer, "yes");
    assertAccepted("Q2", "paidFirst", no.ok ? no.claim.text : "");
    assertAccepted("Q3", null, yes.ok ? yes.claim.text : "");
  });

  test("a search that skips one step misses the bad state and claims \"no\": Lean rejects it", () => {
    // Without the signature rule one forged call marks the order paid. The search never tries it.
    const found = exploreSkipping(order, ["signature"], (state, event) => state === 0 && event === 1);
    const finding = decide(found, badOf(order, "Q2"));
    assert.equal(finding.answer, "no", "the planted bug still claims no");
    const rows = finding.answer === "no" ? finding.rows : [];

    const honest = claim(MODEL_FILE, order, machine("signature"), explore(order, ["signature"]), "Q2");
    assert.equal(honest.ok && honest.claim.answer.answer, "yes", "the true answer is yes");
    const own = checkRows(order, ["signature"], badOf(order, "Q2"), rows);
    assert.equal(!own.ok && own.at, 0, "the tool's own check names row 0");
    assert.equal(claim(MODEL_FILE, order, machine("signature"), found, "Q2").ok, false, "the tool refuses to write this list");

    assertRejected("Q2", "signature", noFile({ ...names("Q2", "signature"), rows: leanRows(order, rows) }), "cert_ok");
  });

  test("a search that forgets which rule was removed claims \"no\" for the wrong machine: Lean rejects it", () => {
    // The list is closed for the full machine. It is written as the answer for the machine without dedupe.
    const found = explore(order, []);
    const rows = rowsOf(order, [], "Q1");
    const own = checkRows(order, ["dedupe"], badOf(order, "Q1"), rows);
    assert.equal(!own.ok && own.at, 1);
    assert.equal(claim(MODEL_FILE, order, machine("dedupe"), found, "Q1").ok, false);

    assertRejected("Q1", "dedupe", noFile({ ...names("Q1", "dedupe"), rows: leanRows(order, rows) }), "cert_ok");
  });

  test("a search that drops one reachable state claims \"no\", which happens to be true: Lean rejects the evidence all the same", () => {
    const honest = rowsOf(order, [], "Q1");
    const last = honest.length - 1;
    const dropped = honest.slice(0, last).map((row) => ({ state: row.state, succ: row.succ.map((j) => (j === last ? 0 : j)) }));
    const own = checkRows(order, [], badOf(order, "Q1"), dropped);
    assert.equal(!own.ok && own.at, 4);

    assertRejected("Q1", null, noFile({ ...names("Q1", null), rows: leanRows(order, dropped) }), "cert_ok");
  });

  test("a search that leaves one event out of every row: Lean rejects it", () => {
    const rows = rowsOf(order, [], "Q2").map((row) => ({ state: row.state, succ: row.succ.slice(0, 1) }));
    const own = checkRows(order, [], badOf(order, "Q2"), rows);
    assert.equal(!own.ok && own.at, 0);

    assertRejected("Q2", null, noFile({ ...names("Q2", null), rows: leanRows(order, rows) }), "cert_ok");
  });

  test("a trace found for another machine and claimed as \"yes\": Lean rejects it", () => {
    // Two successes fulfil twice only when dedupe is off. The trace is written for the machine without the signature rule.
    const finding = decide(explore(order, ["dedupe"]), badOf(order, "Q1"));
    assert.equal(finding.answer, "yes");
    const steps = finding.answer === "yes" ? finding.steps : [];
    const own = checkSteps(order, ["signature"], badOf(order, "Q1"), steps);
    assert.equal(!own.ok && own.at, 2);
    assert.equal(claim(MODEL_FILE, order, machine("signature"), explore(order, ["dedupe"]), "Q1").ok, false);

    assertRejected("Q1", "signature", yesFile({ ...names("Q1", "signature"), steps: leanSteps(order, steps) }), "trace_ok");
  });

  test("a model whose TypeScript step differs from the Lean step on one transition passes the tool's own check: only Lean rejects it", () => {
    // In Lean a forged call to a fresh order is counted. This copy of the machine forgets to count that one call.
    const drifted: Model<State, Event> = { ...order, step: (s, e, off) => (e === "forged" && s.calls === 0 ? s : order.step(s, e, off)) };
    const transitions = explore(order, []).states.flatMap((state) => order.events.map((event) => [state, event] as const));
    const differing = transitions.filter(([state, event]) => order.key(drifted.step(state, event, new Set())) !== order.key(order.step(state, event, new Set())));
    assert.equal(differing.length, 1, "the two machines differ on exactly one transition");

    // The whole tool, self-check included, on the drifted copy. The rule paidFirst holds up nothing,
    // so the machine without it takes the same steps as the full one.
    const result = claim(MODEL_FILE, drifted, machine("paidFirst"), explore(drifted, ["paidFirst"]), "Q1");
    assert.equal(result.ok, true, "the tool's own check cannot see the difference");
    assert.equal(result.ok && result.claim.answer.answer, "no");
    assert.equal(result.ok && result.claim.answer.states, 4, "the drifted copy reaches four states where Lean's machine reaches seven");

    assertRejected("Q1", "paidFirst", result.ok ? result.claim.text : "", "cert_ok");
  });
});
