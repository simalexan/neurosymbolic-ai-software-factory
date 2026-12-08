import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { run } from "../../bin/check-claims.ts";
import { withTempDir } from "../component/helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "check-claims.ts");
const FACTORY_MD = resolve(import.meta.dirname, "..", "..", "..", "..", "..", "FACTORY.md");
const USAGE = "usage: check-claims.ts <file>...\n";

test("usage errors exit 2", () => {
  assert.deepEqual(run([]), { code: 2, stdout: "", stderr: USAGE });
  assert.deepEqual(run(["--fix", "a.md"]), { code: 2, stdout: "", stderr: USAGE });
});

test("clean files pass, and the count is printed", () => {
  withTempDir((dir) => {
    const a = join(dir, "a.md");
    const b = join(dir, "b.md");
    writeFileSync(a, "Goal 1 holds in the model.\n");
    writeFileSync(b, 'Never say "verified system".\n');
    assert.deepEqual(run([a]), { code: 0, stdout: "CLAIMS pass (1 file)\n", stderr: "" });
    assert.deepEqual(run([a, b]), { code: 0, stdout: "CLAIMS pass (2 files)\n", stderr: "" });
  });
});

test("each finding is one line with the file, the line and the column, and the exit is 1", () => {
  withTempDir((dir) => {
    const good = join(dir, "good.md");
    const bad = join(dir, "bad.md");
    writeFileSync(good, "Checked by Lean.\n");
    writeFileSync(bad, "# Notes\n\nThis is a verified system.\nDelivery is guaranteed.\n");
    const outcome = run([good, bad]);
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stderr, "");
    assert.deepEqual(outcome.stdout.split("\n"), [
      `${bad}:3:11: verified-system: never claim a "verified system"; say what was checked: "holds in the model", "checked by Lean"`,
      `${bad}:4:13: guaranteed: "guaranteed" stands on its own here; a sentence may use it only when it also says "in the model"`,
      "CLAIMS fail (2 findings in 1 of 2 files)",
      "",
    ]);
  });
});

test("a file that cannot be read is neither a pass nor a fail: exit 2, and the others are still checked", () => {
  withTempDir((dir) => {
    const bad = join(dir, "bad.md");
    const binary = join(dir, "binary.md");
    const folder = join(dir, "folder");
    writeFileSync(bad, "guaranteed\n");
    writeFileSync(binary, Buffer.from([0x67, 0xff, 0xfe, 0x0a]));
    mkdirSync(folder);
    const outcome = run([join(dir, "absent.md"), binary, folder, bad]);
    assert.equal(outcome.code, 2);
    assert.deepEqual(outcome.stderr.split("\n"), [
      `check-claims: cannot read ${join(dir, "absent.md")} as UTF-8 text`,
      `check-claims: cannot read ${binary} as UTF-8 text`,
      `check-claims: cannot read ${folder} as UTF-8 text`,
      "",
    ]);
    assert.deepEqual(outcome.stdout.split("\n"), [
      `${bad}:1:1: guaranteed: "guaranteed" stands on its own here; a sentence may use it only when it also says "in the model"`,
      "CLAIMS not checked (3 files could not be read)",
      "",
    ]);
  });
});

test("a byte-order mark shifts no column", () => {
  withTempDir((dir) => {
    const file = join(dir, "bom.md");
    writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("guaranteed\n")]));
    assert.match(run([file]).stdout, /bom\.md:1:1: guaranteed: /);
  });
});

test("run from the command line: FACTORY.md passes, and the bytes do not depend on the working directory, time zone or locale", () => {
  const runs = [
    { cwd: resolve(FACTORY_MD, ".."), env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
    { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
  ].map((options) => spawnSync(process.execPath, [BIN, FACTORY_MD], { ...options, encoding: "utf8" }));
  for (const result of runs) {
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "CLAIMS pass (1 file)\n");
    assert.equal(result.stderr, "");
  }
  assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
  withTempDir((dir) => {
    const bad = join(dir, "bad.md");
    writeFileSync(bad, "a verified system\n");
    assert.equal(spawnSync(process.execPath, [BIN, bad], { encoding: "utf8" }).status, 1);
  });
});
