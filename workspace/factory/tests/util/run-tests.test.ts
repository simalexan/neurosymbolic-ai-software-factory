// The test driver's own verdict. A run counts as a pass only when at least one test passed and
// none failed: no test at all, and tests that were all skipped, are both failures. A contract
// test that skips itself for lack of credentials must never read as "the assumption holds".
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parseDirs, reasonFor, shardOf, verdict, type Summary } from "../../bin/run-tests.ts";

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
  assert.deepEqual(parseDirs(["tests", "--skip", "tests/lean/"]), { dirs: ["tests"], skip: ["tests/lean"], oneProcess: false, filesAtOnce: 1, shard: null });
  assert.deepEqual(parseDirs(["tests/lean/cheats", "--one-process"]), { dirs: ["tests/lean/cheats"], skip: [], oneProcess: true, filesAtOnce: 1, shard: null });
  assert.deepEqual(parseDirs(["tests/lean/gate", "--files-at-once", "2"]), { dirs: ["tests/lean/gate"], skip: [], oneProcess: false, filesAtOnce: 2, shard: null });
  for (const wrong of [["tests", "--files-at-once"], ["tests", "--files-at-once", "0"], ["tests", "--files-at-once", "two"], ["tests", "--one-process", "--files-at-once", "2"]]) assert.equal(parseDirs(wrong), null, wrong.join(" "));
  assert.equal(parseDirs(["--skip", "tests/lean"]), null);
  assert.equal(parseDirs(["tests", "--only", "x"]), null);
});

test("the parts of a list together hold each name exactly once", () => {
  const names = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
  assert.deepEqual(shardOf(names, null), names);
  assert.deepEqual(shardOf(names, { index: 2, of: 6 }), ["b", "h"]);
  for (let of = 1; of <= 12; of += 1) {
    const parts = Array.from({ length: of }, (_, i) => shardOf(names, { index: i + 1, of }));
    assert.deepEqual(parts.flat().sort(), names, `${of} parts`);
  }
});

test("a part is written <i>/<n>, both from 1 to 99 and i at most n, and goes with either way of running", () => {
  assert.deepEqual(parseDirs(["tests", "--shard", "2/6"])?.shard, { index: 2, of: 6 });
  assert.deepEqual(parseDirs(["tests", "--one-process", "--shard", "6/6"])?.shard, { index: 6, of: 6 });
  assert.deepEqual(parseDirs(["tests", "--shard", "1/99", "--files-at-once", "2"])?.shard, { index: 1, of: 99 });
  for (const wrong of ["0/6", "7/6", "6", "a/b", "1/0", "01/6", "1/100", "1/2/3", ""]) assert.equal(parseDirs(["tests", "--shard", wrong]), null, wrong);
  assert.equal(parseDirs(["tests", "--shard"]), null);
});

function run(files: Readonly<Record<string, string>>, dir = "tests", options: readonly string[] = []): { status: number | null; stdout: string } {
  const root = mkdtempSync(join(tmpdir(), "factory-run-tests-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    mkdirSync(join(root, dir), { recursive: true });
    // A fresh environment: inside a test, Node marks its children as parts of the running suite, and the driver must count on its own.
    const done = spawnSync(process.execPath, [BIN, root, dir, ...options], { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "" } });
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

test("from the command line: the two halves run different files and together all of them, and a part with nothing in it fails", () => {
  const file = `${HEAD}test("passes", () => {});\n`;
  const files = { "tests/c.test.ts": file, "tests/a.test.ts": file, "tests/b.test.ts": file };
  assert.deepEqual(run(files, "tests", ["--shard", "1/2"]), { status: 0, stdout: "shard 1/2: 2 of 3 test files\ntest-file tests/a.test.ts\ntest-file tests/c.test.ts\ntests 2 passed 2 failed 0 skipped 0 todo 0\nTESTS PASS\n" });
  assert.deepEqual(run(files, "tests", ["--shard", "2/2"]), { status: 0, stdout: "shard 2/2: 1 of 3 test files\ntest-file tests/b.test.ts\ntests 1 passed 1 failed 0 skipped 0 todo 0\nTESTS PASS\n" });
  // planted: more parts than files.
  assert.deepEqual(run(files, "tests", ["--shard", "4/4"]), { status: 1, stdout: "shard 4/4: 0 of 3 test files\ntests 0 passed 0 failed 0 skipped 0 todo 0\nno test ran\nTESTS FAIL\n" });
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
