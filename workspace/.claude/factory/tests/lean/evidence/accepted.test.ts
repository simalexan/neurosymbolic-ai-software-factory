// Lean accepts every certificate the search tool writes, for four models: the library's own
// example, a model with three switches and three questions, one whose events carry a value, and
// one large enough for chunks.
// Each test runs evidence.ts on a throw-away component and builds what it wrote in a fresh tree.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { run } from "../../../bin/evidence.ts";
import { machinesOf } from "../../../src/evidence/claim.ts";
import { readEvidenceFile } from "../../../src/evidence/evidence-file.ts";
import type { EvidenceFile } from "../../../src/types.ts";
import { fixtureModelFile, installFixture, readmeFile, withTempDir, type FixtureName } from "../../evidence/helpers.ts";
import { buildModules, createBuildTree, describeRun, exitStatus, leanErrors, removeBuildTree, writeSource, type BuildTree } from "./hermetic.ts";

function moduleOf(certificate: string): string {
  return certificate.replace(/\.lean$/, "").replaceAll("/", ".");
}

/**
 * A module that restates every claim with the statement model.json gives it and takes the proof
 * from the certificate. It compiles only if each certificate proves exactly what evidence.json
 * says it does: the right answer, about the right machine and the right question.
 */
function answersModule(name: FixtureName, evidence: EvidenceFile): string {
  const modelFile = fixtureModelFile(name);
  const machines = machinesOf(modelFile);
  const lines = evidence.answers.map((entry, index) => {
    const machine = machines.find((candidate) => candidate.without === entry.without)?.name;
    const bad = modelFile.questions.find((question) => question.id === entry.question)?.bad;
    const statement = entry.answer === "no" ? "Never" : "Sometimes";
    return `theorem a${index} : Factory.Machine.${statement} ${machine} ${bad} := ${moduleOf(entry.certificate)}.answer_${entry.answer}\n`;
  });
  return `${evidence.answers.map((entry) => `import ${moduleOf(entry.certificate)}\n`).join("")}\nnamespace Answers\n\n${lines.join("\n")}\nend Answers\n`;
}

/** Runs evidence.ts on a copy of the fixture and puts the model and what was written into the tree. */
async function emitInto(tree: BuildTree, name: FixtureName, modelLean: string | null): Promise<{ evidence: EvidenceFile; modules: string[] }> {
  return withTempDir(async (dir) => {
    const component = installFixture(name, dir);
    const outcome = await run([name, "--components-dir", dir]);
    assert.equal(outcome.code, 0, outcome.stdout + outcome.stderr);
    const read = readEvidenceFile(component);
    assert.equal(read.ok && read.value !== null, true);
    const evidence = read.ok && read.value !== null ? read.value : { component: name, answers: [] };
    writeSource(tree, "Model.lean", modelLean ?? readFileSync(join(component, "Model.lean"), "utf8"));
    for (const entry of evidence.answers) writeSource(tree, entry.certificate, readFileSync(join(component, entry.certificate), "utf8"));
    writeSource(tree, "Answers.lean", answersModule(name, evidence));
    return { evidence, modules: ["Model", ...evidence.answers.map((entry) => moduleOf(entry.certificate)), "Answers"] };
  });
}

function assertBuilt(tree: BuildTree, modules: readonly string[]): void {
  const result = buildModules(tree, modules);
  assert.equal(exitStatus(result), 0, describeRun(result));
  assert.equal(/^(warning|error): /m.test(result.kind === "spawn-error" ? "" : result.stdout), false, describeRun(result));
  for (const module of modules) {
    assert.equal(existsSync(join(tree.work, ".lake", "build", "lib", "lean", `${module.replaceAll(".", "/")}.olean`)), true, `${module} was not compiled`);
  }
}

describe("Lean accepts what the search tool writes", () => {
  let tree: BuildTree;

  before(() => {
    tree = createBuildTree();
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the order model: twelve answers, \"no\" and \"yes\", each with the statement evidence.json names", async () => {
    const { evidence, modules } = await emitInto(tree, "order", null);
    assert.deepEqual(evidence.answers.map((entry) => `${entry.question} ${entry.without ?? "all"} ${entry.answer}`), [
      "Q1 all no", "Q1 signature no", "Q1 dedupe yes", "Q1 paidFirst no",
      "Q2 all no", "Q2 signature yes", "Q2 dedupe no", "Q2 paidFirst no",
      "Q3 all yes", "Q3 signature yes", "Q3 dedupe yes", "Q3 paidFirst yes",
    ]);
    assertBuilt(tree, modules);
  });

  test("planted: a certificate filed under the wrong answer is accepted by Lean as what it proves, and the restated answers refuse it", () => {
    // A true "no" about the full machine, filed as the answer about the machine without dedupe.
    // Lean has no reason to refuse the file. Only a check of each statement against model.json sees
    // it: here the Answers module, in the factory the evidence gate's audit.
    const honest = readFileSync(join(tree.work, "Certs", "Q1_all.lean"), "utf8");
    writeSource(tree, "Certs/Q1_dedupe.lean", honest.replaceAll("Certs.Q1_all", "Certs.Q1_dedupe"));
    const misfiled = buildModules(tree, ["Certs.Q1_dedupe"]);
    assert.equal(exitStatus(misfiled), 0, describeRun(misfiled));
    const answers = buildModules(tree, ["Answers"]);
    assert.equal(exitStatus(answers), 1, describeRun(answers));
    const errors = leanErrors(answers);
    assert.equal(errors.length > 0 && errors.every((error) => error.file === "Answers.lean"), true, describeRun(answers));
  });
});

describe("Lean accepts the tool's files for the library's own example", () => {
  let tree: BuildTree;

  before(() => {
    tree = createBuildTree();
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the bell model of the README: four answers", async () => {
    const { evidence, modules } = await emitInto(tree, "bell", readmeFile("Model.lean"));
    assert.deepEqual(evidence.answers.map((entry) => `${entry.question} ${entry.without ?? "all"} ${entry.answer}`), ["Q1 all no", "Q1 once yes", "Q2 all no", "Q2 once no"]);
    assertBuilt(tree, modules);
  });
});

describe("Lean accepts certificates whose events carry a value", () => {
  let tree: BuildTree;

  before(() => {
    tree = createBuildTree();
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the till model: events printed as bracketed terms, a state with an optional field", async () => {
    const { evidence, modules } = await emitInto(tree, "till", null);
    assert.deepEqual(evidence.answers.map((entry) => `${entry.question} ${entry.without ?? "all"} ${entry.answer}`), ["Q1 all no", "Q1 cap yes", "Q2 all yes", "Q2 cap yes"]);
    assert.deepEqual(evidence.answers[1]?.trace, ["(Model.Event.pay 2)", "(Model.Event.pay 2)", "(Model.Event.pay 2)"]);
    assert.equal(readFileSync(join(tree.work, "Certs", "Q1_cap.lean"), "utf8").includes("  [((Model.Event.pay 2), { total := 2, last := some 2 }),\n"), true);
    assertBuilt(tree, modules);
  });
});

describe("Lean accepts a certificate written in chunks", () => {
  let tree: BuildTree;

  before(() => {
    tree = createBuildTree();
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the grid model: 4,900 states in four chunks", async () => {
    const { evidence, modules } = await emitInto(tree, "grid", null);
    assert.deepEqual(evidence.answers, [{ question: "Q1", without: null, answer: "no", states: 4900, transitions: 9800, trace: null, certificate: "Certs/Q1_all.lean" }]);
    const text = readFileSync(join(tree.work, "Certs", "Q1_all.lean"), "utf8");
    assert.equal(text.includes("theorem chunk_3 : Factory.checkRows Model.machine Model.Q1 cert cert_c3 = true := by decide +kernel\n"), true);
    assertBuilt(tree, modules);
  });
});
