// The `observed` check, the gate's and `connect.ts observed --check`'s: Observed.lean is the text
// connect/observed.json generates, the step is total, and the abstraction the harness ran is the
// one connect/alpha.sha256 approves; the gate adds that factory.json freezes that file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkObservedBytes, readAlphaApproval } from "../../src/connect/observed-check.ts";
import { renderObserved, type ObservedFile } from "../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../src/connect/observed-lean.ts";
import { ALPHA, bellObserved, COMMIT } from "./observed-helpers.ts";

const bytes = (text: string): Uint8Array => Buffer.from(text, "utf8");
const APPROVAL = bytes(`${ALPHA}  components/bell/connect/production/alpha.ts\n`);

function check(file: ObservedFile | null, lean: string | null, approval: Uint8Array | null = APPROVAL, type: string | null = "Spec.Handler") {
  return checkObservedBytes(file === null ? null : bytes(renderObserved(file)), lean === null ? null : bytes(lean), approval, type);
}

test("ok: the generated text and the approved abstraction, with the commit named, or said plainly that none was recorded", () => {
  const withCommit = check(bellObserved(), renderObservedLean(bellObserved(), "Spec.Handler"));
  assert.equal(withCommit.ok, true);
  assert.equal(withCommit.detail, `Observed.lean is the text connect/observed.json generates (2 abstract states, 2 calls, 4 rows, production commit ${COMMIT}); the abstraction is the approved one`);
  const none = check(bellObserved(null), renderObservedLean(bellObserved(null), "Spec.Handler"));
  assert.equal(none.ok, true);
  assert.equal(none.detail, "Observed.lean is the text connect/observed.json generates (2 abstract states, 2 calls, 4 rows, no production commit recorded); the abstraction is the approved one");
});

test("the lines of each failure", () => {
  const lean = renderObservedLean(bellObserved(), "Spec.Handler");
  assert.deepEqual(check(null, null).problems, ["no observed step (neither connect/observed.json nor Observed.lean exists): run the production harness"]);
  assert.deepEqual(check(null, lean).problems, ["Observed.lean exists but connect/observed.json does not: a generated file without its source"]);
  assert.deepEqual(checkObservedBytes(Uint8Array.from([0xff, 0xfe]), bytes(lean), APPROVAL, "Spec.Handler").problems, ["connect/observed.json is not valid UTF-8"]);
  assert.deepEqual(checkObservedBytes(bytes(`${JSON.stringify(JSON.parse(renderObserved(bellObserved())), null, 2)}\n`), bytes(lean), APPROVAL, "Spec.Handler").problems, [
    "connect/observed.json is not byte for byte what the harness writes for its content (it was edited, or written by another program)",
  ]);
  assert.deepEqual(check(bellObserved(), lean, null).problems, ["connect/alpha.sha256 is missing: nobody approved an abstraction"]);
  assert.deepEqual(check(bellObserved(), lean, bytes(`${ALPHA}\n`)).problems, ['connect/alpha.sha256 is not one line "<sha256>  <path of the adapter>"']);
  const other = "dfd1a03e".padEnd(64, "0");
  assert.deepEqual(check(bellObserved(), lean, bytes(`${other}  components/bell/connect/production/alpha.ts\n`)).problems, [
    `the harness ran an abstraction with SHA-256 ${ALPHA}, and connect/alpha.sha256 approves ${other}: a changed abstraction goes back to the person`,
  ]);
  assert.deepEqual(check(bellObserved(), null).problems, ["Observed.lean is missing: run connect.ts observed for this component"]);
  assert.deepEqual(check(bellObserved(), lean.replace("(.s1, .silent)\n    | .s1, .noise", "(.s1, .ring)\n    | .s1, .noise")).problems, [
    "Observed.lean is not the text connect/observed.json generates (first difference at line 21): run connect.ts observed for this component",
  ]);
  assert.deepEqual(check(bellObserved(), lean, APPROVAL, null).problems, ["Observed.lean cannot be generated: factory.json could not be read"]);
  const partial = structuredClone(bellObserved()) as any;
  partial.rows[3] = { state: 1, call: "noise", throws: "RangeError" };
  assert.deepEqual(check(partial as ObservedFile, lean).problems, [
    "production's step threw on 1 of 4 rows (first: state 1 with call noise, RangeError): a partial step gives no total handler, a finding about production",
  ]);
  // Two problems at once: both are named, the first first.
  const two = check(bellObserved(), lean.replace("deriving", "deriving  "), null);
  assert.equal(two.ok, false);
  assert.equal(two.detail.startsWith("2 problems; first: connect/alpha.sha256 is missing"), true, two.detail);
});

test("the approval file: one line, a SHA-256, two spaces, the adapter's path, a newline", () => {
  assert.deepEqual(readAlphaApproval(APPROVAL), { sha256: ALPHA, path: "components/bell/connect/production/alpha.ts" });
  for (const text of [`${ALPHA}  a.ts`, `${ALPHA} a.ts\n`, `${ALPHA.toUpperCase()}  a.ts\n`, `${ALPHA}  a b.ts\n`, `${ALPHA}  a.ts\n\n`]) {
    assert.equal(typeof readAlphaApproval(bytes(text)), "string", JSON.stringify(text));
  }
});
