import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { run } from "../../bin/trust-list.ts";
import { renderReport } from "../../src/report/render-report.ts";
import { readTrustList, trustListLines } from "../../src/report/trust-list.ts";
import { copyFixture, FIXTURES, withTempDir } from "../component/helpers.ts";
import { ATOMIC, GENUINE, inputOf, section, WIRE } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "trust-list.ts");
const USAGE = "usage: trust-list.ts <component> [--components-dir <dir>]\n";

const BELL = `assumption Spec.Handler.step (Spec.lean line 25): ${ATOMIC}
assumption Spec.World.calls (Spec.lean line 41): ${WIRE}
assumption Spec.World.genuine (Spec.lean line 45): ${GENUINE}
TRUST-LIST 3 assumptions, 0 bounds
`;

/** The bell Spec with two `Bound:` lines: one above a def, one above a structure field. */
function specWithBounds(spec: string): string {
  const withDef = spec.replace("/-- How often the bell rings when `calls` arrive from the start. -/", "/-- Bound: rings are counted for one history of calls at a time. -/");
  const withField = withDef.replace("  /-- Whether the button was really pressed. -/", "  /-- Bound: there is one button. -/");
  assert.notEqual(withDef, spec);
  assert.notEqual(withField, withDef);
  return withField;
}

test("usage errors exit 2", () => {
  for (const argv of [[], ["bell", "other"], ["bell", "--json"], ["bell", "--components-dir"]]) assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE }, argv.join(" "));
  assert.deepEqual(run(["Bell", "--components-dir", FIXTURES]), { code: 2, stdout: "", stderr: 'trust-list: not a component name: "Bell"\n' });
  assert.deepEqual(run(["nowhere", "--components-dir", FIXTURES]), { code: 2, stdout: "", stderr: "trust-list: no such component: nowhere\n" });
});

test("every Assumption line with its declaration, in the order of Spec.lean, then a count", () => {
  assert.deepEqual(run(["bell", "--components-dir", FIXTURES]), { code: 0, stdout: BELL, stderr: "" });
});

test("Bound lines follow the assumptions, each with its declaration", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    writeFileSync(join(dir, "Spec.lean"), specWithBounds(readFileSync(join(dir, "Spec.lean"), "utf8")));
    const list = readTrustList(dir);
    assert.ok(list.ok);
    assert.deepEqual(trustListLines(list.value).slice(3), [
      "bound Spec.Handler.rings (Spec.lean line 35): rings are counted for one history of calls at a time.",
      "bound Spec.World.pressed (Spec.lean line 43): there is one button.",
    ]);
    assert.equal(run(["bell", "--components-dir", root]).stdout.endsWith("TRUST-LIST 3 assumptions, 2 bounds\n"), true);
  });
});

test("the report's trust list shows the same bounds, with where each is declared", () => {
  const input = inputOf({});
  assert.ok(input.spec.ok);
  const spec = input.spec.value;
  const bounds = [
    { number: null, sentence: "rings are counted for one history of calls at a time.", line: 34, declaration: "Spec.Handler.rings" },
    { number: null, sentence: "there is one button.", line: 43, declaration: null },
  ];
  const text = renderReport({ ...input, spec: { ok: true, value: { ...spec, bounds } } }).text;
  assert.deepEqual(section(text, "## Trust list").slice(-5), [
    "Bounds written in `Spec.lean`. Each limits what the goals speak about:",
    "",
    "- `rings are counted for one history of calls at a time.` (`Spec.Handler.rings`, Spec.lean line 34)",
    "- `there is one button.` (Spec.lean line 43)",
    "",
  ]);
});

test("a Spec.lean that is missing or does not follow the grammar fails, with its problems and no list", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    const spec = readFileSync(join(dir, "Spec.lean"), "utf8");
    // The planted wrong input: an assumption written as an ordinary comment is not on any list, and the tool says so instead of printing a shorter list.
    writeFileSync(join(dir, "Spec.lean"), spec.replace("/-- Assumption: a press arrives", "/- Assumption: a press arrives"));
    assert.deepEqual(run(["bell", "--components-dir", root]), {
      code: 1,
      stdout: 'FAIL spec Spec.lean line 45: "Assumption:" is not written as a one-line doc comment "/-- Assumption: <sentence> -/"\nTRUST-LIST fail (1 problem)\n',
      stderr: "",
    });
    rmSync(join(dir, "Spec.lean"));
    assert.deepEqual(run(["bell", "--components-dir", root]), { code: 1, stdout: "FAIL spec Spec.lean is missing\nTRUST-LIST fail (1 problem)\n", stderr: "" });
  });
});

test("run from the command line: exit codes, and the same bytes whatever the working directory, time zone and locale", () => {
  const runs = [
    { cwd: FIXTURES, env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
    { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
  ].map((options) => spawnSync(process.execPath, [BIN, "bell", "--components-dir", FIXTURES], { ...options, encoding: "utf8" }));
  for (const result of runs) {
    assert.equal(result.status, 0);
    assert.equal(result.stdout, BELL);
    assert.equal(result.stderr, "");
  }
  assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
});
