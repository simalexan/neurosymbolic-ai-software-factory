import assert from "node:assert/strict";
import { test } from "node:test";
import { answerSlots, evidenceRequest, expectedLines, modelConstants, proofRequest, renderRequest, requestFor } from "../../src/gate/audit-request.ts";
import { readByGate } from "../../src/gate/component-inputs.ts";
import { EVIDENCE_CONTEXT, MANIFEST, MODEL, PROOF_CONTEXT, WRONG } from "./samples.ts";

test("the proof request is the brief's example, built from the manifest alone", () => {
  const request = proofRequest(MANIFEST, WRONG, PROOF_CONTEXT);
  assert.deepEqual(request, {
    componentModules: ["Bridge", "Impl", "Proofs", "Spec", "Verdict", "Wrong"],
    frozenModules: ["Spec"],
    kitModulePrefix: "Factory",
    allowedAxioms: ["propext", "Classical.choice", "Quot.sound"],
    docs: ["Spec.Goal1", "Spec.Goal2"],
    importRules: [{ module: "Bridge", mayImport: ["Spec"] }],
    obligations: [
      { id: "top", theorem: "Verdict.goals_hold", type: { app: ["Spec.Goals", "Impl.handler"] }, optional: false },
      { id: "goal:1", theorem: "Verdict.goal1", type: { app: ["Spec.Goal1", "Impl.handler"] }, optional: false },
      { id: "goal-false:1", theorem: "Verdict.goal1_false", type: { app: ["Factory.FalseAsWritten", "Spec.Handler", "Spec.Goal1"] }, optional: true },
      { id: "goal-refuted:1", theorem: "Verdict.goal1_refuted", type: { not: { app: ["Spec.Goal1", "Impl.handler"] } }, optional: true },
      { id: "goal:2", theorem: "Verdict.goal2", type: { app: ["Spec.Goal2", "Impl.handler"] }, optional: false },
      { id: "goal-false:2", theorem: "Verdict.goal2_false", type: { app: ["Factory.FalseAsWritten", "Spec.Handler", "Spec.Goal2"] }, optional: true },
      { id: "goal-refuted:2", theorem: "Verdict.goal2_refuted", type: { not: { app: ["Spec.Goal2", "Impl.handler"] } }, optional: true },
      { id: "bridge", theorem: "Bridge.holds", type: "Spec.Bridge", optional: false },
      { id: "wrong:noDedupe", theorem: "Wrong.noDedupe_breaks_goal1", type: { not: { app: ["Spec.Goal1", "Wrong.noDedupe"] } }, optional: false },
      { id: "wrong:ringsOnNoise", theorem: "Wrong.ringsOnNoise_breaks_goal2", type: { not: { app: ["Spec.Goal2", "Wrong.ringsOnNoise"] } }, optional: false },
    ],
    specConstants: ["Spec.Handler", "Spec.Goals", "Spec.Goal1", "Spec.Goal2", "Spec.Bridge"],
    declaredIn: [],
    conjunction: { of: "Spec.Goals", parts: ["Spec.Goal1", "Spec.Goal2"] },
  });
});

test("without a bridge there is no bridge obligation, no bridge constant and no import rule for a module that is not there", () => {
  const request = proofRequest({ ...MANIFEST, bridge: null }, { wrong: [] }, { ...PROOF_CONTEXT, componentModules: ["Spec", "Impl", "Verdict"] });
  assert.deepEqual(request.obligations.map((o) => o.id), ["top", "goal:1", "goal-false:1", "goal-refuted:1", "goal:2", "goal-false:2", "goal-refuted:2"]);
  assert.deepEqual(request.specConstants, ["Spec.Handler", "Spec.Goals", "Spec.Goal1", "Spec.Goal2"]);
  assert.deepEqual(request.importRules, []);
});

test("a frozen module the gate did not compile is not sent as frozen", () => {
  const request = proofRequest(MANIFEST, WRONG, { ...PROOF_CONTEXT, frozenModules: ["Spec", "Model", "Spec"] });
  assert.deepEqual(request.frozenModules, ["Spec"]);
});

test("planted: a wrong version that names a goal the manifest does not have gets no obligation", () => {
  const stray = { name: "ghost", mistake: "Breaks a goal nobody approved.", implementation: "Wrong.ghost", goal: 7, theorem: "Wrong.ghost_breaks_goal7" };
  const request = proofRequest(MANIFEST, { wrong: [...WRONG.wrong, stray] }, PROOF_CONTEXT);
  assert.equal(request.obligations.some((o) => o.id === "wrong:ghost"), false);
});

test("the evidence request asks for both answers of every question, for the full machine and for each switch, all optional", () => {
  const request = evidenceRequest(MODEL, EVIDENCE_CONTEXT);
  assert.deepEqual(
    request.obligations.map((o) => `${o.id} ${o.theorem} ${o.optional}`),
    [
      "answer-no:Q1:all Certs.Q1_all.answer_no true",
      "answer-yes:Q1:all Certs.Q1_all.answer_yes true",
      "answer-no:Q1:once Certs.Q1_once.answer_no true",
      "answer-yes:Q1:once Certs.Q1_once.answer_yes true",
      "answer-no:Q2:all Certs.Q2_all.answer_no true",
      "answer-yes:Q2:all Certs.Q2_all.answer_yes true",
      "answer-no:Q2:once Certs.Q2_once.answer_no true",
      "answer-yes:Q2:once Certs.Q2_once.answer_yes true",
    ],
  );
  assert.deepEqual(request.obligations[0]?.type, { app: ["Factory.Machine.Never", "Model.State", "Model.Event", "Model.machine", "Model.Q1"] });
  assert.deepEqual(request.obligations[3]?.type, { app: ["Factory.Machine.Sometimes", "Model.State", "Model.Event", "Model.without_once", "Model.Q1"] });
  assert.deepEqual(request.specConstants, []);
  assert.equal(request.conjunction, null);
});

test("the evidence request holds every constant model.json names to module Model", () => {
  const request = evidenceRequest(MODEL, EVIDENCE_CONTEXT);
  assert.deepEqual(modelConstants(MODEL), ["Model.State", "Model.Event", "Model.machine", "Model.without_once", "Model.Q1", "Model.Q2"]);
  assert.deepEqual(request.declaredIn, modelConstants(MODEL).map((constant) => ({ constant, module: "Model" })));
  // planted: a model.json that names a machine and a predicate written in a certificate file. The
  // statements follow model.json, as they must; the requirement still says `Model`.
  const elsewhere = { ...MODEL, machine: "Certs.Q1_all.easy", questions: [{ id: "Q1", sentence: "Can the bell ring twice?", bad: "Certs.Q1_all.never" }] };
  const planted = evidenceRequest(elsewhere, EVIDENCE_CONTEXT);
  assert.deepEqual(planted.obligations[0]?.type, { app: ["Factory.Machine.Never", "Model.State", "Model.Event", "Certs.Q1_all.easy", "Certs.Q1_all.never"] });
  assert.deepEqual(planted.declaredIn.filter((entry) => entry.constant.startsWith("Certs.")), [
    { constant: "Certs.Q1_all.easy", module: "Model" },
    { constant: "Certs.Q1_all.never", module: "Model" },
  ]);
  const lines = expectedLines(request).map((line) => line.present);
  assert.deepEqual(lines.slice(lines.indexOf("obligation:answer-yes:Q2:once") + 1), [
    "declared:Model.State",
    "declared:Model.Event",
    "declared:Model.machine",
    "declared:Model.without_once",
    "declared:Model.Q1",
    "declared:Model.Q2",
    "imports",
    "closed-world",
    "replay",
    "flags",
    "tables",
  ]);
});

test("the statements of the evidence request are a function of model.json alone: nothing of evidence.json can reach them", () => {
  // The builder takes the model and the compiled modules, and has no parameter an evidence file could come in by.
  assert.equal(evidenceRequest.length, 2);
  const again = evidenceRequest(structuredClone(MODEL), structuredClone(EVIDENCE_CONTEXT));
  assert.equal(renderRequest(again), renderRequest(evidenceRequest(MODEL, EVIDENCE_CONTEXT)));
  assert.equal(readByGate("evidence.json", "evidence"), false);
  assert.equal(readByGate("evidence.json", "proof"), false);
});

test("answer slots come per question: the full machine first, then the switches in model.json's order", () => {
  assert.deepEqual(
    answerSlots(MODEL).map((slot) => `${slot.question}/${slot.without ?? "all"}/${slot.machine}/${slot.bad}`),
    ["Q1/all/Model.machine/Model.Q1", "Q1/once/Model.without_once/Model.Q1", "Q2/all/Model.machine/Model.Q2", "Q2/once/Model.without_once/Model.Q2"],
  );
});

test("the evidence gate has no request without a model", () => {
  assert.equal(requestFor("evidence", MANIFEST, WRONG, null, EVIDENCE_CONTEXT), null);
  assert.notEqual(requestFor("proof", MANIFEST, WRONG, null, PROOF_CONTEXT), null);
});

test("the expected lines follow the request: an optional obligation may print either of two ids", () => {
  const lines = expectedLines(proofRequest(MANIFEST, WRONG, PROOF_CONTEXT));
  assert.deepEqual(
    lines.map((line) => (line.absent === null ? line.present : `${line.present}|${line.absent}`)),
    [
      "request",
      "load",
      "obligation:top",
      "obligation:goal:1",
      "obligation:goal-false:1|obligation-absent:goal-false:1",
      "obligation:goal-refuted:1|obligation-absent:goal-refuted:1",
      "obligation:goal:2",
      "obligation:goal-false:2|obligation-absent:goal-false:2",
      "obligation:goal-refuted:2|obligation-absent:goal-refuted:2",
      "obligation:bridge",
      "obligation:wrong:noDedupe",
      "obligation:wrong:ringsOnNoise",
      "spec:Spec.Handler",
      "spec:Spec.Goals",
      "spec:Spec.Goal1",
      "spec:Spec.Goal2",
      "spec:Spec.Bridge",
      "conjunction",
      "doc:Spec.Goal1",
      "doc:Spec.Goal2",
      "imports",
      "closed-world",
      "replay",
      "flags",
      "tables",
    ],
  );
  assert.equal(expectedLines(evidenceRequest(MODEL, EVIDENCE_CONTEXT)).some((line) => line.present === "conjunction"), false);
});

test("the request file is JSON the auditor's strict reader takes: every key written, an absent conjunction left out", () => {
  const proof = JSON.parse(renderRequest(proofRequest(MANIFEST, WRONG, PROOF_CONTEXT))) as Record<string, unknown>;
  assert.deepEqual(Object.keys(proof).sort(), ["allowedAxioms", "componentModules", "conjunction", "declaredIn", "docs", "frozenModules", "importRules", "kitModulePrefix", "obligations", "specConstants"]);
  const evidence = JSON.parse(renderRequest(evidenceRequest(MODEL, EVIDENCE_CONTEXT))) as Record<string, unknown>;
  assert.equal(Object.hasOwn(evidence, "conjunction"), false);
  assert.equal(renderRequest(evidenceRequest(MODEL, EVIDENCE_CONTEXT)).endsWith("\n"), true);
});

test("each answer theorem is held to its own certificate module, so no other certificate file can hold it; no proof-gate theorem is placed", () => {
  const evidence = evidenceRequest(MODEL, EVIDENCE_CONTEXT);
  for (const o of evidence.obligations) assert.equal(o.module, o.theorem.slice(0, o.theorem.lastIndexOf(".")), o.id);
  assert.equal(evidence.obligations[2]?.module, "Certs.Q1_once");
  const proof = proofRequest(MANIFEST, WRONG, PROOF_CONTEXT);
  assert.equal(proof.obligations.every((o) => o.module === undefined), true);
  const written = JSON.parse(renderRequest(proof)) as { obligations: Record<string, unknown>[] };
  assert.equal(written.obligations.some((o) => Object.hasOwn(o, "module")), false);
});
