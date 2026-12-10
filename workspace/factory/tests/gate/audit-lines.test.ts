import assert from "node:assert/strict";
import { test } from "node:test";
import { holdDocs, holdKitStatements, idMismatch, kitConstantsOf, noteLookAlikes, parseAuditLines, readAudit } from "../../src/gate/audit-lines.ts";
import { evidenceRequest, proofRequest, type ExpectedLine } from "../../src/gate/audit-request.ts";
import { EVIDENCE_CONTEXT, MANIFEST, MODEL, PROOF_CONTEXT, WRONG } from "./samples.ts";
import type { Check } from "../../src/types.ts";

const EXPECTED: ExpectedLine[] = [
  { present: "request", absent: null },
  { present: "load", absent: null },
  { present: "obligation:top", absent: null },
  { present: "obligation:goal-false:1", absent: "obligation-absent:goal-false:1" },
  { present: "replay", absent: null },
];

function output(lines: readonly Check[]): string {
  return lines.map((line) => `${JSON.stringify({ id: line.id, ok: line.ok, detail: line.detail })}\n`).join("");
}

const ALL_OK: Check[] = [
  { id: "request", ok: true, detail: "read" },
  { id: "load", ok: true, detail: "loaded" },
  { id: "obligation:top", ok: true, detail: "theorem" },
  { id: "obligation-absent:goal-false:1", ok: true, detail: "not declared" },
  { id: "replay", ok: true, detail: "accepted" },
];

test("an auditor run that fits its protocol is usable, with every line", () => {
  const reading = readAudit(EXPECTED, { kind: "exited", status: 0 }, output(ALL_OK));
  assert.equal(reading.usable, true);
  assert.deepEqual(reading.lines, ALL_OK);
});

test("an optional obligation may print its present id or its absent id, and nothing else", () => {
  const present = ALL_OK.map((line) => (line.id === "obligation-absent:goal-false:1" ? { ...line, id: "obligation:goal-false:1" } : line));
  assert.equal(readAudit(EXPECTED, { kind: "exited", status: 0 }, output(present)).usable, true);
  const required = ALL_OK.map((line) => (line.id === "obligation:top" ? { ...line, id: "obligation-absent:top" } : line));
  const reading = readAudit(EXPECTED, { kind: "exited", status: 0 }, output(required));
  assert.equal(reading.usable, false);
  assert.match(reading.usable ? "" : reading.problem, /line 3 of the auditor's output is obligation-absent:top where the request calls for obligation:top/);
});

test("exit 1 with a failing line is usable: the failing line is the finding", () => {
  const lines = ALL_OK.map((line) => (line.id === "replay" ? { ...line, ok: false, detail: "the kernel rejected a declaration" } : line));
  const reading = readAudit(EXPECTED, { kind: "exited", status: 1 }, output(lines));
  assert.equal(reading.usable, true);
  assert.match(reading.usable ? reading.summary : "", /exited 1; 1 line failed/);
});

test("planted: an exit code that contradicts the lines is not usable", () => {
  const failing = ALL_OK.map((line) => (line.id === "replay" ? { ...line, ok: false } : line));
  assert.equal(readAudit(EXPECTED, { kind: "exited", status: 0 }, output(failing)).usable, false);
  assert.equal(readAudit(EXPECTED, { kind: "exited", status: 1 }, output(ALL_OK)).usable, false);
});

test("planted: a short list, an extra line and a reordered list are not usable, and none of their lines is shown", () => {
  const short = readAudit(EXPECTED, { kind: "exited", status: 0 }, output(ALL_OK.slice(0, 4)));
  const extra = readAudit(EXPECTED, { kind: "exited", status: 0 }, output([...ALL_OK, { id: "tables", ok: true, detail: "" }]));
  const swapped = readAudit(EXPECTED, { kind: "exited", status: 0 }, output([ALL_OK[1], ALL_OK[0], ...ALL_OK.slice(2)].flatMap((line) => (line === undefined ? [] : [line]))));
  for (const reading of [short, extra, swapped]) {
    assert.equal(reading.usable, false);
    assert.deepEqual(reading.lines, []);
  }
  assert.match(short.usable ? "" : short.problem, /line 5 of the auditor's output is nothing where the request calls for replay/);
  assert.match(extra.usable ? "" : extra.problem, /printed 6 lines where the request calls for 5; the first extra one is tables/);
});

test("a crash, a signal and a timeout are not usable", () => {
  assert.match(String((readAudit(EXPECTED, { kind: "exited", status: 139 }, output(ALL_OK.slice(0, 2))) as { problem: string }).problem), /stopped with exit code 139/);
  assert.match(String((readAudit(EXPECTED, { kind: "stopped", how: "was stopped by SIGSEGV" }, "") as { problem: string }).problem), /the auditor was stopped by SIGSEGV/);
});

test("exit 2 is 'could not run': the request or load line says why, and is shown", () => {
  const load = [ALL_OK[0], { id: "load", ok: false, detail: "no .olean for module Spec" }].flatMap((line) => (line === undefined ? [] : [line]));
  const reading = readAudit(EXPECTED, { kind: "exited", status: 2 }, output(load));
  assert.equal(reading.usable, false);
  assert.match(reading.usable ? "" : reading.problem, /could not run: load: no \.olean for module Spec/);
  assert.deepEqual(reading.lines.map((line) => line.id), ["request", "load"]);
  // Exit 2 with a full list of ok lines explains nothing and is refused whole.
  const silent = readAudit(EXPECTED, { kind: "exited", status: 2 }, output(ALL_OK));
  assert.deepEqual(silent.lines, []);
});

test("planted: output that is not check lines is refused at the first bad line", () => {
  assert.deepEqual(parseAuditLines('{"id":"request","ok":true,"detail":"x"}\nnot json\n'), { problem: "line 2 of the auditor's output is not JSON" });
  assert.deepEqual(parseAuditLines('{"id":"request","ok":"yes","detail":"x"}\n'), { problem: "line 1 of the auditor's output does not have exactly the keys id, ok, detail" });
  assert.deepEqual(parseAuditLines('{"ok":true,"id":"request","detail":"x"}\n'), { problem: "line 1 of the auditor's output does not have exactly the keys id, ok, detail" });
  assert.deepEqual(parseAuditLines('{"id":"request","ok":true,"detail":"x","more":1}\n'), { problem: "line 1 of the auditor's output does not have exactly the keys id, ok, detail" });
  assert.deepEqual(parseAuditLines("[1]\n"), { problem: "line 1 of the auditor's output is not an object" });
  assert.deepEqual(parseAuditLines(""), { lines: [] });
});

test("idMismatch is null exactly when every id is one the request allows in that place", () => {
  assert.equal(idMismatch(EXPECTED, ALL_OK), null);
  assert.notEqual(idMismatch(EXPECTED, []), null);
});

test("a doc line stays ok only when the compiled doc string is the keyword line, character for character", () => {
  const sentence = "Goal 1: The bell rings at most once, however many times the press arrives.";
  const lines: Check[] = [
    { id: "doc:Spec.Goal1", ok: true, detail: sentence },
    { id: "replay", ok: true, detail: "accepted" },
  ];
  assert.deepEqual(holdDocs(lines, new Map([["Spec.Goal1", [sentence]]])), lines);

  const other = holdDocs(lines, new Map([["Spec.Goal1", ["Goal 1: The bell rings at most twice."]]]));
  assert.equal(other[0]?.ok, false);
  assert.match(other[0]?.detail ?? "", /^the compiled doc string is not the keyword line of Spec\.lean; compiled: "Goal 1: The bell rings at most once/);
  assert.deepEqual(other[1], lines[1]);

  // One space more is another sentence.
  assert.equal(holdDocs(lines, new Map([["Spec.Goal1", [`${sentence} `]]]))[0]?.ok, false);
  // Two keyword lines above one constant cannot both be its doc string.
  assert.equal(holdDocs(lines, new Map([["Spec.Goal1", [sentence, sentence]]]))[0]?.ok, false);
  // A doc line the gate did not ask for is not waved through.
  assert.equal(holdDocs(lines, new Map())[0]?.ok, false);
});

test("a doc line the auditor failed keeps the auditor's reason", () => {
  const failed: Check[] = [{ id: "doc:Spec.Goal1", ok: false, detail: "no doc string" }];
  assert.deepEqual(holdDocs(failed, new Map([["Spec.Goal1", ["Goal 1: x"]]])), failed);
});

test("the kit constants of a statement are the names under the kit's prefix, wherever they stand", () => {
  assert.deepEqual(kitConstantsOf({ app: ["Factory.Machine.Never", "Model.State", "Model.Event", "Model.machine", "Model.Q1"] }, "Factory"), ["Factory.Machine.Never"]);
  assert.deepEqual(kitConstantsOf({ not: { app: ["Spec.Goal1", "Wrong.noDedupe"] } }, "Factory"), []);
  assert.deepEqual(kitConstantsOf({ not: { app: ["Spec.Goal1", { app: ["Factory.pick", "Factory"] }] } }, "Factory"), ["Factory.pick", "Factory"]);
  assert.deepEqual(kitConstantsOf("FactoryLike.Never", "Factory"), []);
  assert.deepEqual(kitConstantsOf("Spec.Factory.Never", "Factory"), []);
});

test("planted: an accepted statement that names a kit constant fails when the kit's statements module was not compiled", () => {
  const proof = proofRequest(MANIFEST, WRONG, PROOF_CONTEXT);
  const lines: Check[] = [
    { id: "obligation:goal:1", ok: true, detail: "theorem Verdict.goal1 : Spec.Goal1 Impl.handler" },
    { id: "obligation:goal-false:1", ok: true, detail: "theorem Verdict.goal1_false : Factory.FalseAsWritten Spec.Handler Spec.Goal1" },
    { id: "obligation-absent:goal-false:2", ok: true, detail: "not declared" },
    { id: "replay", ok: true, detail: "accepted" },
  ];
  const held = holdKitStatements(lines, proof.obligations, [], "Factory", "Factory.Statements");
  assert.deepEqual(held.map((line) => line.ok), [true, false, true, true]);
  assert.equal(held[1]?.detail, "its statement names Factory.FalseAsWritten, and the kit module Factory.Statements is not among the compiled modules, so that constant is not the kit's");
  // Another kit module does not help: only the one that declares the statements does.
  assert.equal(holdKitStatements(lines, proof.obligations, ["Factory.Tree"], "Factory", "Factory.Statements")[1]?.ok, false);
  // With the statements module compiled every line passes through untouched.
  assert.deepEqual(holdKitStatements(lines, proof.obligations, ["Factory", "Factory.Statements"], "Factory", "Factory.Statements"), lines);
});

test("every answer names a kit constant, so no answer counts without the kit; a failed line keeps its own reason", () => {
  const evidence = evidenceRequest(MODEL, EVIDENCE_CONTEXT);
  const lines: Check[] = [
    { id: "obligation:answer-no:Q1:all", ok: true, detail: "theorem" },
    { id: "obligation:answer-yes:Q1:once", ok: false, detail: "its type is something else" },
  ];
  const held = holdKitStatements(lines, evidence.obligations, [], "Factory", "Factory.Statements");
  assert.equal(held[0]?.ok, false);
  assert.deepEqual(held[1], lines[1]);
});

test("a statement that differs from the expected one only in characters outside ASCII says which characters, by code point", () => {
  const iota = String.fromCodePoint(0x399);
  const line: Check = { id: "obligation:goal:2", ok: false, detail: `its type is \`Spec.Goal2 ${iota}mpl.handler\`, expected exactly \`Spec.Goal2 Impl.handler\`` };
  assert.deepEqual(noteLookAlikes([line]), [{ ...line, detail: `${line.detail}; the two differ only where a character is not ASCII: character 12 is U+0399 where U+0049 is expected` }]);
  // Any other difference is left as the auditor wrote it: the lengths differ, or the differing characters are plain ASCII.
  const others: Check[] = [
    { id: "obligation:goal:2", ok: false, detail: "its type is `Or (Spec.Goal2 Impl.handler) True`, expected exactly `Spec.Goal2 Impl.handler`" },
    { id: "obligation:wrong:noDedupe", ok: false, detail: "its type is `Not (Spec.Goal1 Wrong.mute)`, expected exactly `Not (Spec.Goal1 Wrong.nDdup)`" },
    { id: "obligation:goal:1", ok: true, detail: `theorem Verdict.goal1 : Spec.Goal1 ${iota}mpl.handler` },
    { id: "doc:Spec.Goal1", ok: false, detail: `its type is \`${iota}\`, expected exactly \`I\`` },
  ];
  assert.deepEqual(noteLookAlikes(others), others);
});
