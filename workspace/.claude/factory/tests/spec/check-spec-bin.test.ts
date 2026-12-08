import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parseArgs, run } from "../../bin/check-spec.ts";
import { copyFixture, FIXTURES, withTempDir } from "../component/helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "check-spec.ts");

const PASS = `ok manifest factory.json: 2 goals, a bridge, 4 frozen paths
ok spec Spec.lean: 2 goals, 3 sub-goals, 3 assumptions, 0 bounds
ok sentences 2 goals and 3 assumptions agree with Spec.lean
CHECK-SPEC pass
`;

test("usage errors exit 2", () => {
  for (const argv of [[], ["bell", "extra"], ["--components-dir", "x"], ["bell", "--components-dir"], ["bell", "--verbose"]]) {
    assert.equal(parseArgs(argv), null, argv.join(" "));
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: "usage: check-spec.ts <component> [--components-dir <dir>]\n" });
  }
  assert.deepEqual(run(["Bell", "--components-dir", FIXTURES]), { code: 2, stdout: "", stderr: 'check-spec: not a component name: "Bell"\n' });
  assert.deepEqual(run(["nowhere", "--components-dir", FIXTURES]), { code: 2, stdout: "", stderr: "check-spec: no such component: nowhere\n" });
});

test("the fixture passes, with one line per check", () => {
  assert.deepEqual(run(["bell", "--components-dir", FIXTURES]), { code: 0, stdout: PASS, stderr: "" });
});

test("each problem is printed once, under the check that found it first", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    writeFileSync(join(dir, "goals.md"), readFileSync(join(dir, "goals.md"), "utf8").replace("never pressed", "not pressed"));
    writeFileSync(join(dir, "Spec.lean"), readFileSync(join(dir, "Spec.lean"), "utf8").replace("/-- Sub-goal 1: At the start", "/-- Sub-goal 1:  At the start"));
    const outcome = run(["bell", "--components-dir", root]);
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.split("\n"), [
      "ok manifest factory.json: 2 goals, a bridge, 4 frozen paths",
      "FAIL spec Spec.lean line 60: the sentence starts or ends with a space (exactly one space separates it from what is around it)",
      'FAIL spec Spec.lean line 61: def Sub1 has no "Sub-goal 1:" line directly above it',
      'FAIL spec Spec.lean "Sub-goal N:" lines must be numbered 1, 2, 3 in order with no gaps; found 2, 3',
      'FAIL sentences goals.md line 2: goal 2 is not word for word the "Goal 2:" line of Spec.lean (line 52); they first differ at character 41',
      "CHECK-SPEC fail (4 problems)",
      "",
    ]);
    assert.equal(outcome.stdout.includes(root), false);
  });
});

test("a broken manifest is reported under manifest, and sentences says what it could not compare", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    writeFileSync(join(dir, "factory.json"), readFileSync(join(dir, "factory.json"), "utf8").replace('"factory": 1', '"factory": 2'));
    assert.deepEqual(run(["bell", "--components-dir", root]), {
      code: 1,
      stdout:
        "FAIL manifest factory.json: factory must be 1, found 2\nok spec Spec.lean: 2 goals, 3 sub-goals, 3 assumptions, 0 bounds\nFAIL sentences factory.json has problems, so its goals were not compared with Spec.lean\nCHECK-SPEC fail (2 problems)\n",
      stderr: "",
    });
  });
});

test("run from the command line: exit codes, and the same bytes whatever the working directory, time zone and locale", () => {
  const runs = [
    { cwd: FIXTURES, env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
    { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
  ].map((options) => spawnSync(process.execPath, [BIN, "bell", "--components-dir", FIXTURES], { ...options, encoding: "utf8" }));
  for (const result of runs) {
    assert.equal(result.status, 0);
    assert.equal(result.stdout, PASS);
    assert.equal(result.stderr, "");
  }
  assert.equal(spawnSync(process.execPath, [BIN, "forms", "--components-dir", FIXTURES], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
});
