// The emitter's text against the three files the library's README prints, against the library's
// own reference writer at sizes nobody types by hand, and against the scan for generated files.
import assert from "node:assert/strict";
import { test } from "node:test";
import { leanRows, leanSteps } from "../../src/evidence/claim.ts";
import { chunkedNoFile, noFile, noFileFor, yesFile, type CertRow, type NoCertificate, type YesCertificate } from "../../src/evidence/emit.ts";
import { decide, explore } from "../../src/evidence/search.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import * as reference from "../lean/certlib/shapes.ts";
import bell from "./fixtures/bell/tools/model.ts";
import grid from "./fixtures/grid/tools/model.ts";
import { badOf, readmeFile } from "./helpers.ts";

/** The bell machine's "no" certificate for a question, from this kit's own search. */
function bellNo(question: string): NoCertificate {
  const finding = decide(explore(bell, []), badOf(bell, question));
  assert.equal(finding.answer, "no");
  const rows = finding.answer === "no" ? leanRows(bell, finding.rows) : [];
  return { module: `Certs.${question}_all`, state: "Model.State", machine: "Model.machine", bad: `Model.${question}`, rows };
}

function bellYes(): YesCertificate {
  const finding = decide(explore(bell, ["once"]), badOf(bell, "Q1"));
  assert.equal(finding.answer, "yes");
  const steps = finding.answer === "yes" ? leanSteps(bell, finding.steps) : [];
  return { module: "Certs.Q1_once", state: "Model.State", event: "Model.Event", machine: "Model.without_once", bad: "Model.Q1", steps };
}

/** Rows with made-up states: the shapes do not depend on what a row says. */
function plainRows(n: number, events: number): CertRow[] {
  return Array.from({ length: n }, (_, i) => ({ state: `{ n := ${i} }`, succ: Array.from({ length: events }, (_unused, k) => (i * 7 + k) % n) }));
}

function synthetic(n: number, events: number): NoCertificate {
  return { module: "Certs.Q7_all", state: "Model.State", machine: "Model.machine", bad: "Model.Q7", rows: plainRows(n, events) };
}

test("search and emitter together print the README's \"no\" file byte for byte", () => {
  assert.equal(noFile(bellNo("Q1")), readmeFile("Certs/Q1_all.lean"));
  assert.equal(noFileFor(bellNo("Q1"), bell.events.length), readmeFile("Certs/Q1_all.lean"));
});

test("search and emitter together print the README's \"yes\" file byte for byte", () => {
  assert.equal(yesFile(bellYes()), readmeFile("Certs/Q1_once.lean"));
});

test("the emitter prints the README's chunked \"no\" file byte for byte", () => {
  assert.equal(chunkedNoFile(bellNo("Q2"), 1), readmeFile("Certs/Q2_all.lean"));
});

test("a start state that is already bad gives an empty trace", () => {
  const text = yesFile({ ...bellYes(), steps: [] });
  assert.equal(text.includes("noncomputable def trace : List (Model.Event × Model.State) :=\n  []\n\n"), true);
});

test("the emitter and the library's reference writer agree at every small size and depth", () => {
  for (let n = 0; n <= 70; n += 1) {
    const mine = synthetic(n, 3);
    const theirs = { ...mine, model: "Model" };
    assert.equal(noFile(mine), reference.noFile(theirs), `n = ${n}`);
    for (const depth of [1, 2, 3, 4, 7]) assert.equal(chunkedNoFile(mine, depth), reference.chunkedNoFile(theirs, depth), `n = ${n}, depth = ${depth}`);
  }
  for (const steps of [0, 1, 2, 9]) {
    const mine: YesCertificate = { ...bellYes(), steps: Array.from({ length: steps }, (_, i) => ({ event: "Model.Event.ring", state: `{ n := ${i} }` })) };
    assert.equal(yesFile(mine), reference.yesFile({ ...mine, model: "Model" }), `steps = ${steps}`);
  }
});

test("the emitter and the reference writer choose the same shape and the same depth", () => {
  for (const [n, events] of [[1333, 6], [1334, 6], [2000, 4], [2001, 4], [4900, 2]] as const) {
    const mine = synthetic(n, events);
    const theirs = { ...mine, model: "Model" };
    const expected = reference.needsChunks(n, events) ? reference.chunkedNoFile(theirs, reference.chunkDepth(n, events)) : reference.noFile(theirs);
    assert.equal(noFileFor(mine, events), expected, `n = ${n}, events = ${events}`);
  }
});

test("the grid's 4,900 rows are written in chunks: four below the top three rows, each named in the proof", () => {
  const finding = decide(explore(grid, []), badOf(grid, "Q1"));
  assert.equal(finding.answer, "no");
  const rows = finding.answer === "no" ? leanRows(grid, finding.rows) : [];
  const text = noFileFor({ module: "Certs.Q1_all", state: "Model.State", machine: "Model.machine", bad: "Model.Q1", rows }, grid.events.length);
  assert.deepEqual(text.match(/^noncomputable def \w+/gm), ["noncomputable def cert_c0", "noncomputable def cert_c1", "noncomputable def cert_c2", "noncomputable def cert_c3", "noncomputable def cert"]);
  assert.deepEqual(text.match(/^theorem \w+/gm), ["theorem chunk_0", "theorem chunk_1", "theorem chunk_2", "theorem chunk_3", "theorem rows_ok", "theorem start_ok", "theorem cert_ok", "theorem answer_no"]);
  assert.equal(
    text.includes("  (Factory.checkRows_node (by decide +kernel) (Factory.checkRows_node (by decide +kernel) chunk_0 chunk_1) (Factory.checkRows_node (by decide +kernel) chunk_2 chunk_3))\n"),
    true,
  );
  // Every row is printed exactly once, wherever the tree was cut.
  assert.equal(text.match(/\(Factory\.Row\.mk /g)?.length, 4900);
  for (const row of [0, 1, 2, 3, 4899]) assert.equal(text.split(`(Factory.Row.mk ${rows[row]?.state} [`).length, 2, `row ${row}`);
});

test("every shape ends with a newline, uses LF only and has no space at a line's end", () => {
  const texts = [noFile(bellNo("Q1")), chunkedNoFile(synthetic(40, 3), 3), yesFile(bellYes()), yesFile({ ...bellYes(), steps: [] })];
  for (const text of texts) {
    assert.equal(text.endsWith("\n") && !text.endsWith("\n\n"), true);
    assert.equal(text.includes("\r"), false);
    assert.equal(/[ \t]$/m.test(text), false);
  }
});

test("every shape passes the scan for generated files", () => {
  const texts = [noFile(bellNo("Q1")), chunkedNoFile(bellNo("Q2"), 1), chunkedNoFile(synthetic(40, 3), 3), yesFile(bellYes()), yesFile({ ...bellYes(), steps: [] })];
  for (const text of texts) assert.deepEqual(scanLean(text, "generated"), []);
});

test("planted: a chunk depth that is not a whole number from 1 up is refused", () => {
  for (const depth of [0, -1, 1.5, Number.NaN]) assert.throws(() => chunkedNoFile(synthetic(10, 2), depth), RangeError);
});

test("planted: leanRows and leanSteps refuse a term that could change the file around it", () => {
  const finding = decide(explore(bell, []), badOf(bell, "Q1"));
  const rows = finding.answer === "no" ? finding.rows : [];
  for (const bad of ["{ a := 1 }\n\nset_option debug.skipKernelTC true", "sorry", "(by decide)", "{ a := 1 } -- x", "Model.State.mk true 0 false"]) {
    assert.throws(() => leanRows({ ...bell, leanState: () => bad }, rows), /cannot go into a certificate/, bad);
  }
  const yes = decide(explore(bell, ["once"]), badOf(bell, "Q1"));
  const steps = yes.answer === "yes" ? yes.steps : [];
  assert.throws(() => leanSteps({ ...bell, leanEvent: () => "Model.Event.ring, sorry" }, steps), /leanEvent of step 1 .*cannot go into a certificate/);
  assert.throws(() => leanSteps({ ...bell, leanState: () => "x)" }, steps), /leanState of step 1 .*cannot go into a certificate/);
});
