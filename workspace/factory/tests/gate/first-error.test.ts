import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMessages, firstBuildProblem, memoryCapFiles, showBuildMessage } from "../../src/gate/first-error.ts";

// What `lake build Component --wfail --keep-toolchain --no-ansi` printed for a component with a
// false `decide` in Wrong.lean and two errors and a `sorry` in Verdict.lean (Lean 4.36.0), with
// the trace lines shortened.
const LOG = [
  "✔ [2/14] Built Spec (210ms)",
  "✔ [8/14] Built Proofs (193ms)",
  "✖ [10/14] Building Wrong (194ms)",
  "trace: .> LEAN_PATH=/tmp/x/lib /Users/someone/.elan/toolchains/t/bin/lean /tmp/x/Wrong.lean -o /tmp/x/Wrong.olean",
  "error: Wrong.lean:28:42: Tactic `decide` proved that the proposition",
  "  1 = 2",
  "is false",
  "✖ [12/14] Building Verdict (166ms)",
  "trace: .> LEAN_PATH=/tmp/x/lib /Users/someone/.elan/toolchains/t/bin/lean /tmp/x/Verdict.lean",
  "error: Verdict.lean:8:55: Application type mismatch: The last",
  "  Proofs.sub2",
  "argument has type",
  "  Spec.Sub2 Impl.handler",
  "but is expected to have type",
  "  Spec.Sub3 Impl.handler",
  "in the application",
  "  ⟨Proofs.sub2, Proofs.sub2⟩",
  "warning: Verdict.lean:10:8: declaration uses `sorry`",
  "error: Verdict.lean:12:43: Invalid projection: Index `3` is invalid for this structure; it must be between 1 and 2",
  "",
  "Note: The expression",
  "  goals_hold",
  "has type",
  "  Spec.Goal1 Impl.handler ∧ Spec.Goal2 Impl.handler",
  "which has only 2 fields",
  "Some required targets logged failures:",
  "- Wrong",
  "- Verdict",
  "",
].join("\n");

test("the first error is the first by file, line and column, not the first Lake happened to print", () => {
  const problem = firstBuildProblem(LOG);
  assert.equal(problem.errors, 3);
  assert.equal(problem.warnings, 1);
  assert.deepEqual(problem.first, {
    severity: "error",
    file: "Verdict.lean",
    line: 8,
    column: 55,
    text: "Application type mismatch: The last Proofs.sub2 argument has type Spec.Sub2 Impl.handler but is expected to have type Spec.Sub3 Impl.handler in the application ⟨Proofs.sub2, Proofs.sub2⟩",
  });
});

test("the same log with its jobs in another order gives the same first error", () => {
  const lines = LOG.split("\n");
  const wrongBlock = lines.slice(2, 7);
  const reordered = [...lines.slice(0, 2), ...lines.slice(7, 25), ...wrongBlock, ...lines.slice(25)].join("\n");
  assert.notEqual(reordered, LOG);
  assert.deepEqual(firstBuildProblem(reordered), firstBuildProblem(LOG));
});

test("a message is its first paragraph: notes and search-path lists after a blank line are left out", () => {
  const messages = buildMessages(LOG);
  assert.equal(messages.find((message) => message.line === 12)?.text, "Invalid projection: Index `3` is invalid for this structure; it must be between 1 and 2");
  const unknownImport = ["error: Verdict.lean:1:0: unknown module prefix 'Model'", "", "No directory 'Model' or file 'Model.olean' in the search path entries:", "/tmp/gate-abc/ws/components/bell/.lake/build/lib/lean", "/Users/someone/.elan/toolchains/t/lib/lean"].join("\n");
  const first = firstBuildProblem(unknownImport).first;
  assert.equal(first === null ? "" : showBuildMessage(first), "Verdict.lean:1:0: error: unknown module prefix 'Model'");
});

test("no timing, job number or trace line reaches a message", () => {
  for (const message of buildMessages(LOG)) {
    assert.equal(/ms\)|\[[0-9]+\/[0-9]+\]|trace:|\/tmp\/|\/Users\//.test(showBuildMessage(message)), false, showBuildMessage(message));
  }
});

test("with no error the first warning is reported: the gate builds with --wfail", () => {
  const log = ["✖ [12/14] Building Verdict (166ms)", "warning: Verdict.lean:10:8: declaration uses `sorry`", "warning: Impl.lean:3:4: unused variable `x`", "error: build failed"].join("\n");
  const problem = firstBuildProblem(log);
  assert.equal(problem.errors, 0);
  assert.equal(problem.warnings, 2);
  assert.equal(problem.first === null ? "" : showBuildMessage(problem.first), "Impl.lean:3:4: warning: unused variable `x`");
});

test("a certificate's file keeps its folder, and a log without a positioned message has no first problem", () => {
  const cert = "error: Certs/Q1_all.lean:27:78: Tactic `decide` proved that the proposition\n  Factory.checkNever Model.machine Model.Q1 cert = true\nis false\n";
  assert.equal(firstBuildProblem(cert).first?.file, "Certs/Q1_all.lean");
  assert.deepEqual(firstBuildProblem("error: build failed\n"), { errors: 0, warnings: 0, first: null });
  assert.deepEqual(firstBuildProblem(""), { errors: 0, warnings: 0, first: null });
});

// What Lake printed for a certificate whose kernel check needed more memory than the cap of the
// generated lakefile allows (Lean 4.36.0, cap lowered to 600 MB for the experiment).
const OVER_THE_CAP = [
  "✔ [39/43] Built Proofs (196ms)",
  "✖ [41/43] Building Certs.Q1_all (6.9s)",
  "trace: .> LEAN_PATH=/tmp/x/lib /Users/someone/.elan/toolchains/t/bin/lean -M 600 /tmp/x/Certs/Q1_all.lean",
  "error: Certs/Q1_all.lean:27:83: Tactic `decide` failed. The elaborator is able to reduce the `Decidable` instance, but the kernel fails with:",
  "",
  "  (kernel) excessive memory consumption detected",
  "Some required targets logged failures:",
  "- Certs.Q1_all",
  "error: build failed",
  "",
].join("\n");

test("a first paragraph that ends in a colon is followed to what it announces: the kernel's reason is part of the message", () => {
  const problem = firstBuildProblem(OVER_THE_CAP);
  assert.equal(problem.errors, 1);
  assert.equal(
    problem.first === null ? "" : showBuildMessage(problem.first),
    "Certs/Q1_all.lean:27:83: error: Tactic `decide` failed. The elaborator is able to reduce the `Decidable` instance, but the kernel fails with: (kernel) excessive memory consumption detected",
  );
  // Only one more paragraph, and only after a colon: the note under an ordinary error stays out.
  assert.equal(firstBuildProblem(LOG).first?.text.includes("Note:"), false);
  const twice = OVER_THE_CAP.replace("  (kernel) excessive memory consumption detected", "  (kernel) excessive memory consumption detected:\n\n  and a third paragraph");
  assert.equal(firstBuildProblem(twice).first?.text.endsWith("excessive memory consumption detected:"), true);
});

test("a build that stopped at the memory cap is reported by file, the same way whichever declaration Lean happened to be in", () => {
  // Two runs of one build over the cap (seen on Lean 4.36.0): the check is made from time to
  // time, so the error lands on another line, in another form, and a second one may join it.
  const other = [
    "✖ [41/43] Building Certs.Q1_all (6.2s)",
    "error: Certs/Q1_all.lean:9:8: (kernel) excessive memory consumption detected",
    "error: Certs/Q1_all.lean:27:83: (kernel) excessive memory consumption detected",
    "✖ [42/43] Building Certs.Q2_all (6.4s)",
    "error: Certs/Q2_all.lean:27:83: Tactic `decide` failed. The elaborator is able to reduce the `Decidable` instance, but the kernel fails with:",
    "",
    "  (kernel) excessive memory consumption detected",
    "error: build failed",
    "",
  ].join("\n");
  assert.deepEqual(memoryCapFiles(OVER_THE_CAP), ["Certs/Q1_all.lean"]);
  assert.deepEqual(memoryCapFiles(other), ["Certs/Q1_all.lean", "Certs/Q2_all.lean"]);
  // The two logs differ in line, column, wording and count; the first file over the cap is the same.
  assert.notDeepEqual(firstBuildProblem(other), firstBuildProblem(OVER_THE_CAP));
  assert.equal(memoryCapFiles(other)[0], memoryCapFiles(OVER_THE_CAP)[0]);
  // An ordinary failed build names no such file.
  assert.deepEqual(memoryCapFiles(LOG), []);
});
