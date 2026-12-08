import assert from "node:assert/strict";
import { test } from "node:test";
import { needsNoSandbox, NO_SANDBOX_FLAG, readLakeCheck, sandboxNote, SKIPPED_AT_STANDARD } from "../../src/gate/kernel-independent.ts";
import { rejectionMessage, replayedModules } from "../../src/gate/kernel.ts";
import { PARANOID_KERNELS } from "../../src/gate/pins.ts";

// What `lake check --from-export <file> --paranoid --inadvisably-no-sandbox` printed on stdout for
// the honest bell component, and for the same component with a kernel-skipped false lemma (Lean 4.36.0).
const ACCEPTED = [
  "Running Lean paranoid kernel on solution",
  "Lean paranoid kernel accepts the solution",
  "Running lean4lean kernel on solution",
  "checked 1544 declarations",
  "lean4lean kernel accepts the solution",
  "Running nanoda kernel on solution",
  "nanoda kernel accepts the solution",
  "Running con-leche kernel on solution",
  "con-leche: accepted 1543 declarations (--verified)",
  "con-leche kernel accepts the solution",
  "Running con-ron kernel on solution",
  "con-ron: accepted 1543 declarations (--verified)",
  "con-ron kernel accepts the solution",
  "Running Lean default kernel on solution",
  "Lean default kernel accepts the solution",
  "Uses axioms: propext, Quot.sound",
  "",
].join("\n");

const REJECTED = [
  "Running Lean paranoid kernel on solution",
  "Lean paranoid kernel rejected the solution",
  "Running lean4lean kernel on solution",
  "lean4lean kernel rejected the solution",
  "Running nanoda kernel on solution",
  "nanoda kernel rejected the solution",
  "Running con-leche kernel on solution",
  "con-leche kernel rejected the solution",
  "Running con-ron kernel on solution",
  "con-ron kernel rejected the solution",
  "Running Lean default kernel on solution",
  "Lean default kernel rejected the solution",
  "",
].join("\n");

test("lake check's output is read for which kernel accepted, which rejected, and which axioms it names", () => {
  assert.deepEqual(readLakeCheck(ACCEPTED), { accepted: [...PARANOID_KERNELS], rejected: [], axioms: ["propext", "Quot.sound"] });
  assert.deepEqual(readLakeCheck(REJECTED), { accepted: [], rejected: [...PARANOID_KERNELS], axioms: null });
});

test("planted: a kernel that printed nothing is not among the accepted ones", () => {
  const withoutNanoda = ACCEPTED.split("\n").filter((line) => !line.includes("nanoda")).join("\n");
  const reading = readLakeCheck(withoutNanoda);
  assert.deepEqual(PARANOID_KERNELS.filter((name) => !reading.accepted.includes(name)), ["nanoda"]);
  assert.deepEqual(readLakeCheck(""), { accepted: [], rejected: [], axioms: null });
});

test("the six kernels the gate requires are the six this toolchain reports on, sorted", () => {
  assert.deepEqual([...PARANOID_KERNELS], ["Lean default", "Lean paranoid", "con-leche", "con-ron", "lean4lean", "nanoda"]);
  assert.deepEqual([...PARANOID_KERNELS], [...PARANOID_KERNELS].sort());
});

test("without Linux bubblewrap the flag is passed, and the note says so in words a report can quote", () => {
  assert.equal(needsNoSandbox("darwin"), true);
  assert.equal(needsNoSandbox("linux"), false);
  assert.equal(sandboxNote("darwin").includes(NO_SANDBOX_FLAG), true);
  assert.match(sandboxNote("darwin"), /the checkers ran without one$/);
  assert.equal(sandboxNote("linux").includes(NO_SANDBOX_FLAG), false);
});

test("the skipped line is the brief's, and starts with the word the report looks for", () => {
  assert.equal(SKIPPED_AT_STANDARD, "skipped (standard level)");
  assert.equal(SKIPPED_AT_STANDARD.startsWith("skipped"), true);
});

test("leanchecker -v names each module it replayed", () => {
  assert.deepEqual(replayedModules("replaying Wrong\nreplaying Certs.Q1_all\n"), ["Certs.Q1_all", "Wrong"]);
  assert.deepEqual(replayedModules(""), []);
  assert.deepEqual(replayedModules("replaying\nsomething else\n"), []);
});

test("a rejection is reported by what follows 'uncaught exception:'", () => {
  const stderr = "leanchecker found a problem in Verdict\nuncaught exception: while replaying declaration 'Verdict.zero_eq_one._proof_1_1':\n(kernel) application type mismatch\n  id (Eq.refl Bool.true)\n";
  assert.equal(rejectionMessage(stderr).startsWith("while replaying declaration 'Verdict.zero_eq_one._proof_1_1':\n(kernel) application type mismatch"), true);
  assert.equal(rejectionMessage("Segmentation fault"), "the kernel rejected a declaration");
});
