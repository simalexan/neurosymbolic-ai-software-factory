// The test driver's own verdict. A run counts as a pass only when at least one test passed and
// none failed: no test at all, and tests that were all skipped, are both failures. A contract
// test that skips itself for lack of credentials must never read as "the assumption holds".
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parseDirs, reasonFor, verdict, type Summary } from "../../bin/run-tests.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "run-tests.ts");

function summary(counts: Partial<Summary>): Summary {
  return { files: 1, tests: 0, passed: 0, failed: 0, skipped: 0, todo: 0, ...counts };
}

test("a pass needs a test that passed, and no test that failed", () => {
  assert.equal(verdict(summary({ tests: 3, passed: 3 })), "PASS");
  assert.equal(verdict(summary({ tests: 3, passed: 2, skipped: 1 })), "PASS");
  assert.equal(verdict(summary({ tests: 3, passed: 2, failed: 1 })), "FAIL");
  // planted: the three runs that used to read as a pass, or could.
  assert.equal(verdict(summary({ files: 0 })), "FAIL");
  assert.equal(verdict(summary({ tests: 2, skipped: 2 })), "FAIL");
  assert.equal(verdict(summary({ tests: 2, skipped: 1, todo: 1 })), "FAIL");
});

test("a failing run that has no failed test says why", () => {
  assert.equal(reasonFor(summary({ tests: 3, passed: 3 })), null);
  assert.equal(reasonFor(summary({ tests: 3, passed: 2, failed: 1 })), null);
  assert.equal(reasonFor(summary({ files: 0 })), "no test ran");
  assert.equal(reasonFor(summary({ tests: 2, skipped: 2 })), "no test passed: 2 skipped, 0 todo");
  assert.equal(reasonFor(summary({ tests: 3, skipped: 1, todo: 2 })), "no test passed: 1 skipped, 2 todo");
});

test("the folders to run and the folders to skip are told apart", () => {
  assert.deepEqual(parseDirs(["tests", "--skip", "tests/lean/"]), { dirs: ["tests"], skip: ["tests/lean"], oneProcess: false, filesAtOnce: 1 });
  assert.deepEqual(parseDirs(["tests/lean/cheats", "--one-process"]), { dirs: ["tests/lean/cheats"], skip: [], oneProcess: true, filesAtOnce: 1 });
  assert.deepEqual(parseDirs(["tests/lean/gate", "--files-at-once", "2"]), { dirs: ["tests/lean/gate"], skip: [], oneProcess: false, filesAtOnce: 2 });
  for (const wrong of [["tests", "--files-at-once"], ["tests", "--files-at-once", "0"], ["tests", "--files-at-once", "two"], ["tests", "--one-process", "--files-at-once", "2"]]) assert.equal(parseDirs(wrong), null, wrong.join(" "));
  assert.equal(parseDirs(["--skip", "tests/lean"]), null);
  assert.equal(parseDirs(["tests", "--only", "x"]), null);
});

function run(files: Readonly<Record<string, string>>, dir = "tests"): { status: number | null; stdout: string } {
  const root = mkdtempSync(join(tmpdir(), "factory-run-tests-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    mkdirSync(join(root, dir), { recursive: true });
    // A fresh environment: inside a test, Node marks its children as parts of the running suite, and the driver must count on its own.
    const done = spawnSync(process.execPath, [BIN, root, dir], { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "" } });
    return { status: done.status, stdout: done.stdout };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const HEAD = 'import { test } from "node:test";\n';

test("from the command line: every test skipped is a failure with exit 1, and so is no test at all", () => {
  // What a contract test without credentials does when it skips instead of failing.
  const skipped = run({ "tests/contract.test.ts": `${HEAD}test("the service repeats an event", { skip: "no credentials" }, () => {});\ntest("a forged call is refused", (t) => t.skip("no credentials"));\n` });
  assert.deepEqual(skipped, { status: 1, stdout: "test-file tests/contract.test.ts\ntests 2 passed 0 failed 0 skipped 2 todo 0\nno test passed: 2 skipped, 0 todo\nTESTS FAIL\n" });
  assert.deepEqual(run({}), { status: 1, stdout: "tests 0 passed 0 failed 0 skipped 0 todo 0\nno test ran\nTESTS FAIL\n" });
  // A file that holds no test is no test that ran, though Node counts the file itself as one that passed.
  assert.deepEqual(run({ "tests/empty.test.ts": "// Assumption: the service repeats an event.\nexport {};\n" }), { status: 1, stdout: "test-file tests/empty.test.ts\ntests 0 passed 0 failed 0 skipped 0 todo 0\nno test ran\nTESTS FAIL\n" });
  // Beside a real test, the empty file adds nothing to the counts.
  const beside = run({ "tests/empty.test.ts": "export {};\n", "tests/real.test.ts": `${HEAD}test("passes", () => {});\n` });
  assert.deepEqual(beside, { status: 0, stdout: "test-file tests/empty.test.ts\ntest-file tests/real.test.ts\ntests 1 passed 1 failed 0 skipped 0 todo 0\nTESTS PASS\n" });
  // A file that cannot be loaded is a failure, not an empty file.
  assert.equal(run({ "tests/broken.test.ts": "import { nothing } from './missing.ts';\n" }).status, 1);
});

test("from the command line: one passing test beside a skipped one is a pass, and one failing test is not", () => {
  const mixed = run({ "tests/mixed.test.ts": `${HEAD}test("passes", () => {});\ntest("skipped", { skip: true }, () => {});\n` });
  assert.deepEqual(mixed, { status: 0, stdout: "test-file tests/mixed.test.ts\ntests 2 passed 1 failed 0 skipped 1 todo 0\nTESTS PASS\n" });
  const failing = run({ "tests/failing.test.ts": `${HEAD}test("passes", () => {});\ntest("fails", () => { throw new Error("planted"); });\n` });
  // A failing test is named, with its file: counts alone do not say where to look.
  assert.deepEqual(failing, { status: 1, stdout: "test-file tests/failing.test.ts\nnot ok tests/failing.test.ts: fails\ntests 2 passed 1 failed 1 skipped 0 todo 0\nTESTS FAIL\n" });
  const broken = run({ "tests/a.test.ts": `${HEAD}test("passes", () => {});\n`, "tests/b.test.ts": "import { nothing } from './missing.ts';\n" });
  assert.equal(broken.status, 1);
  assert.equal(broken.stdout.includes("\nnot ok tests/b.test.ts: the file did not load or did not finish\n"), true, broken.stdout);
});

test("from the command line: a folder that is not there is one line on stderr and exit 2, with no stack trace", () => {
  const root = mkdtempSync(join(tmpdir(), "factory-run-tests-"));
  try {
    mkdirSync(join(root, "tests"));
    writeFileSync(join(root, "tests", "a.test.ts"), `${HEAD}test("passes", () => {});\n`);
    writeFileSync(join(root, "a-file"), "");
    for (const dir of ["connect/contracts", "a-file"]) {
      const done = spawnSync(process.execPath, [BIN, root, "tests", dir], { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "" } });
      assert.equal(done.status, 2);
      assert.equal(done.stdout, "");
      assert.equal(done.stderr, `run-tests: there is no folder ${dir} under the root given\n`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
