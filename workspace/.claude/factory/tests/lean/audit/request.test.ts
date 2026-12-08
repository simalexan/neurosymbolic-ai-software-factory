// When the auditor cannot run it says so on one line and exits 2: a request it will not guess
// about, or compiled modules it cannot load. The request parser is strict, and every refusal
// below is a planted wrong input.
import assert from "node:assert/strict";
import { closeSync, copyFileSync, mkdirSync, openSync, rmSync, truncateSync, writeSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { audit, buildFixture, closeWorkspace, compiledDir, openWorkspace, requestOf, runAuditor, runAuditorIn, writeRequest } from "./harness.ts";
import type { AuditRequest, Workspace } from "./harness.ts";

let ws: Workspace;
let honestDir: string;
/** A folder with no compiled module in it. */
let emptyDir: string;

before(() => {
  ws = openWorkspace();
  honestDir = buildFixture(ws, "honest", ["honest"]);
  emptyDir = join(ws.root, "empty");
  mkdirSync(emptyDir);
});

after(() => {
  closeWorkspace(ws);
});

function refused(request: AuditRequest | string, detail: RegExp): void {
  const run = audit(ws, honestDir, request);
  assert.equal(run.status, 2, run.stdout);
  assert.equal(run.checks.length, 1, run.stdout);
  assert.equal(run.checks[0]?.id, "request");
  assert.equal(run.checks[0]?.ok, false);
  assert.match(run.checks[0]?.detail ?? "", detail);
}

const honest = (): AuditRequest => requestOf("honest");
const withTop = (top: Record<string, unknown>): string =>
  JSON.stringify({ ...honest(), obligations: [{ id: "top", theorem: "Verdict.goals_hold", type: "Spec.Bridge", ...top }] });

const malformed: readonly (readonly [string, AuditRequest | string, RegExp])[] = [
  ["text that is not JSON", "{ not json", /^not valid JSON \(offset \d+: /],
  ["JSON followed by more text", `${JSON.stringify(honest())} trailing`, /^not valid JSON /],
  ["a key written twice", '{"componentModules":["Spec"],"componentModules":["Impl"]}', /^not valid JSON \(.*duplicate object key/],
  ["an array instead of an object", "[]", /^request: expected an object$/],
  ["an unknown key", JSON.stringify({ ...honest(), allowFlagged: ["Impl.fast"] }), /^request: unknown key "allowFlagged" /],
  ["a misspelt key", JSON.stringify({ ...honest(), allowedAxiom: [] }), /^request: unknown key "allowedAxiom" /],
  ["a missing required key", JSON.stringify({ ...honest(), allowedAxioms: undefined }), /^request: missing key "allowedAxioms"$/],
  ["a string where a list belongs", JSON.stringify({ ...honest(), componentModules: "Spec" }), /^componentModules: expected an array$/],
  ["a number where a name belongs", JSON.stringify({ ...honest(), kitModulePrefix: 7 }), /^kitModulePrefix: expected a string$/],
  ["no component module", { ...honest(), componentModules: [], frozenModules: [], importRules: [] }, /^componentModules: expected at least one module$/],
  ["no obligation", { ...honest(), obligations: [] }, /^obligations: expected at least one obligation /],
  ["a module listed twice", { ...honest(), componentModules: [...honest().componentModules, "Impl"] }, /^componentModules: Impl is listed twice$/],
  ["a frozen module that is not a component module", { ...honest(), frozenModules: ["Spec", "Goals"] }, /^frozenModules: Goals is not listed in componentModules$/],
  ["a component module under the kit prefix", { ...honest(), componentModules: [...honest().componentModules, "Factory.Evil"] }, /^componentModules: Factory\.Evil lies under the kit prefix Factory$/],
  ["a component module under a toolchain root", { ...honest(), componentModules: [...honest().componentModules, "Init.Evil"] }, /^componentModules: Init\.Evil uses a root reserved for the toolchain$/],
  ["an import rule for an unknown module", { ...honest(), importRules: [{ module: "Bridges", mayImport: ["Spec"] }] }, /^importRules: Bridges is not listed in componentModules$/],
  ["an unknown key inside an import rule", JSON.stringify({ ...honest(), importRules: [{ module: "Bridge", mayImport: ["Spec"], also: [] }] }), /^importRules\[0\]: unknown key "also" /],
  ["an empty conjunction", { ...honest(), conjunction: { of: "Spec.Goals", parts: [] } }, /^conjunction\.parts: expected at least one part$/],
  ["an unknown key inside the conjunction", JSON.stringify({ ...honest(), conjunction: { of: "Spec.Goals", parts: ["Spec.Goal1"], order: "any" } }), /^conjunction: unknown key "order" /],
  ["a spec constant listed twice", { ...honest(), specConstants: ["Spec.Goals", "Spec.Goals"] }, /^specConstants: Spec\.Goals is listed twice$/],
  ["a declared-in requirement listed twice", { ...honest(), declaredIn: [{ constant: "Impl.handler", module: "Impl" }, { constant: "Impl.handler", module: "Proofs" }] }, /^declaredIn: Impl\.handler is listed twice$/],
  ["an unknown key inside a declared-in requirement", JSON.stringify({ ...honest(), declaredIn: [{ constant: "Impl.handler", module: "Impl", orIn: "Proofs" }] }), /^declaredIn\[0\]: unknown key "orIn" /],
  ["a declared-in requirement without a module", JSON.stringify({ ...honest(), declaredIn: [{ constant: "Impl.handler" }] }), /^declaredIn\[0\]: missing key "module"$/],
  ["a declared-in list that is not a list", JSON.stringify({ ...honest(), declaredIn: { "Impl.handler": "Impl" } }), /^declaredIn: expected an array$/],
  ["an obligation id used twice", { ...honest(), obligations: [...honest().obligations, ...honest().obligations] }, /^obligations: id "top" is used twice$/],
  ["an obligation id with a space", withTop({ id: "top theorem" }), /^obligations\[0\]\.id: "top theorem" is not an id /],
  ["an obligation without a theorem", withTop({ theorem: undefined }), /^obligations\[0\]: missing key "theorem"$/],
  ["an unknown key inside an obligation", withTop({ axioms: [] }), /^obligations\[0\]: unknown key "axioms" /],
  ["optional that is not a boolean", withTop({ optional: "yes" }), /^obligations\[0\]\.optional: expected true or false$/],
  ["a module that is not a name", withTop({ module: "Certs/Q1_all" }), /^obligations\[0\]\.module: name "Certs\/Q1_all" is not a plain dotted identifier /],
  ["a module that is not a string", withTop({ module: ["Verdict"] }), /^obligations\[0\]\.module: /],
  ["a type expression with two keys", withTop({ type: { app: ["Spec.Goals", "Impl.handler"], not: "Spec.Bridge" } }), /^obligations\[0\]\.type: a type expression is /],
  ["an application without an argument", withTop({ type: { app: ["Spec.Goals"] } }), /^obligations\[0\]\.type\.app: expected a function and at least one argument$/],
  ["a type expression that is a number", withTop({ type: 3 }), /^obligations\[0\]\.type: a type expression is /],
  ["a name in guillemets", withTop({ theorem: "«Verdict.goals_hold»" }), /^obligations\[0\]\.theorem: name "«Verdict\.goals_hold»" is not a plain dotted identifier /],
  ["a name with a numeric component", withTop({ theorem: "Verdict.1" }), /^obligations\[0\]\.theorem: name "Verdict\.1" is not a plain dotted identifier /],
  ["a name with a space", withTop({ theorem: "Verdict.goals hold" }), /^obligations\[0\]\.theorem: name "Verdict\.goals hold" is not a plain dotted identifier /],
  ["a name with an empty component", withTop({ theorem: "Verdict..goals_hold" }), /^obligations\[0\]\.theorem: name "Verdict\.\.goals_hold" has an empty component$/],
  ["an empty name", withTop({ theorem: "" }), /^obligations\[0\]\.theorem: empty name$/],
  ["a name with a line break", withTop({ type: "Spec.Bridge\nImpl.handler" }), /^obligations\[0\]\.type: name .* is not a plain dotted identifier /],
];

for (const [what, request, detail] of malformed) {
  test(`a malformed request is refused: ${what}`, () => {
    refused(request, detail);
  });
}

test("names with letters outside ASCII, primes and marks are handled, not refused", () => {
  const request: AuditRequest = {
    ...honest(),
    obligations: [{ id: "odd", theorem: "Verdict.goal₁'", type: { app: ["Spec.Goalα?", "Impl.handler!"] }, optional: true }],
  };
  const run = audit(ws, honestDir, request);
  assert.equal(run.status, 0, run.stdout);
  assert.equal(run.checks.some((c) => c.id === "obligation-absent:odd"), true);
});

test("a request file that does not exist", () => {
  const run = runAuditor(ws, honestDir, ["no-such-request.json"], [compiledDir(honestDir)]);
  assert.equal(run.status, 2);
  assert.deepEqual(run.checks, [{ id: "request", ok: false, detail: "the request file could not be read" }]);
});

test("wrong arguments print the usage and exit 2", () => {
  for (const args of [[], ["a.json", "b.json"], ["--replay=off"], ["--tables"]]) {
    const run = runAuditor(ws, honestDir, args, [compiledDir(honestDir)]);
    assert.equal(run.status, 2);
    assert.equal(run.checks.length, 1);
    assert.equal(run.checks[0]?.id, "request");
    assert.match(run.checks[0]?.detail ?? "", /^usage: auditor <request\.json>/);
  }
});

test("compiled modules that are not there: could not run, exit 2, no absolute path", () => {
  const name = writeRequest(emptyDir, honest());
  const run = runAuditor(ws, emptyDir, [name], [emptyDir]);
  assert.equal(run.status, 2, run.stdout);
  assert.deepEqual(run.checks.map((c) => [c.id, c.ok]), [["request", true], ["load", false]]);
  assert.equal(
    run.checks[1]?.detail,
    ["Spec", "Bridge", "Impl", "Proofs", "Verdict", "Wrong"].map((m) => `module ${m}: no compiled .olean on the search path (LEAN_PATH)`).join("; "),
  );
});

test("one compiled module missing: could not run, and the message names it", () => {
  const dir = buildFixture(ws, "one-missing", ["honest"]);
  rmSync(join(compiledDir(dir), "Proofs.olean"));
  const run = audit(ws, dir, honest());
  assert.equal(run.status, 2, run.stdout);
  assert.equal(run.checks[1]?.id, "load");
  assert.equal(run.checks[1]?.detail, "module Proofs: no compiled .olean on the search path (LEAN_PATH)");
});

function overwrite(file: string, offset: number, text: string): void {
  const fd = openSync(file, "r+");
  writeSync(fd, Buffer.from(text), 0, text.length, offset);
  closeSync(fd);
}

test("a compiled module written by another Lean: could not run, before the file is mapped", () => {
  const dir = buildFixture(ws, "other-lean", ["honest"]);
  // Bytes 40 to 79 of an .olean name the commit of the Lean that wrote it.
  overwrite(join(compiledDir(dir), "Proofs.olean"), 40, "0000000000000000000000000000000000000000");
  const run = audit(ws, dir, honest());
  assert.equal(run.status, 2, run.stdout);
  assert.deepEqual(run.checks.map((c) => [c.id, c.ok]), [["request", true], ["load", false]]);
  assert.equal(run.checks[1]?.detail, "module Proofs: its .olean was not written by the toolchain under LEAN_SYSROOT (the first 80 bytes differ)");
});

test("a compiled module with a damaged marker, and one cut short: could not run", () => {
  const dir = buildFixture(ws, "damaged", ["honest"]);
  overwrite(join(compiledDir(dir), "Proofs.olean"), 0, "not-lean");
  truncateSync(join(compiledDir(dir), "Wrong.olean"), 20);
  const run = audit(ws, dir, honest());
  assert.equal(run.status, 2, run.stdout);
  assert.equal(run.checks[1]?.id, "load");
  assert.equal(
    run.checks[1]?.detail,
    "module Proofs: its .olean was not written by the toolchain under LEAN_SYSROOT (the first 80 bytes differ); " +
      "module Wrong: its .olean is unreadable or too short to be a compiled module",
  );
});

test("two modules that declare the same definition cannot be loaded together", () => {
  const dir = buildFixture(ws, "clash", ["honest"]);
  // The same compiled file under a second module name: every constant of Impl is now declared twice.
  copyFileSync(join(compiledDir(dir), "Impl.olean"), join(compiledDir(dir), "Twin.olean"));
  const request: AuditRequest = { ...honest(), componentModules: [...honest().componentModules, "Twin"] };
  const run = audit(ws, dir, request);
  assert.equal(run.status, 2, run.stdout);
  assert.equal(run.checks[1]?.id, "load");
  assert.match(run.checks[1]?.detail ?? "", /^the compiled modules could not be loaded: import Twin failed, environment already contains '/);
});

test("without LEAN_SYSROOT and without a lean on the PATH: could not run", () => {
  const name = writeRequest(honestDir, honest());
  const run = runAuditorIn(ws, honestDir, [name], { LEAN_PATH: compiledDir(honestDir), PATH: "/usr/bin:/bin" });
  assert.equal(run.status, 2, run.stdout);
  assert.deepEqual(run.checks.map((c) => [c.id, c.ok]), [["request", true], ["load", false]]);
  assert.equal(run.checks[1]?.detail, "cannot find the toolchain: set LEAN_SYSROOT (or run under `lake env`)");
});

test("LEAN_SYSROOT that is not a toolchain: could not run", () => {
  const name = writeRequest(honestDir, honest());
  const run = runAuditorIn(ws, honestDir, [name], { LEAN_SYSROOT: emptyDir, LEAN_PATH: compiledDir(honestDir), PATH: "/usr/bin:/bin" });
  assert.equal(run.status, 2, run.stdout);
  assert.equal(run.checks[1]?.id, "load");
  assert.equal(run.checks[1]?.detail, "the toolchain has no lib/lean folder under LEAN_SYSROOT");
});
