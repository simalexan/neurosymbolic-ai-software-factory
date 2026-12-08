import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { run } from "../../bin/connect.ts";
import { run as runLakefile } from "../../bin/lakefile.ts";
import { copyFixture, withTempDir, writeFiles } from "../component/helpers.ts";
import { BELL_TABLE_LEAN, bellTableJson, damaged } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "connect.ts");
const USAGE =
  "usage: connect.ts table <component> [--check] [--components-dir <dir>]\n       connect.ts observed <component> [--check] [--components-dir <dir>]\n       connect.ts contracts <component> [--components-dir <dir>]\n";
const WIRE = "the wire delivers calls in any order and any number of times.";
const GENUINE = "a press arrives only if the button was really pressed.";
const ATOMIC = "one call reads and writes the memory in a single step, and calls never overlap.";
const NOTE = "note: contract tests run against the real service and were not run here; a listed file shows that a test exists, not that it passes";

/** A temp components folder holding a copy of the bell fixture. */
function withBell(body: (root: string, dir: string) => void): void {
  withTempDir((root) => body(root, copyFixture("bell", root)));
}

test("usage errors exit 2 and print nothing on stdout", () => {
  for (const argv of [[], ["bell"], ["tables", "bell"], ["table"], ["table", "bell", "extra"], ["table", "bell", "--check", "--check"], ["table", "bell", "--fix"], ["contracts", "bell", "--check"], ["contracts"], ["table", "bell", "--components-dir"]]) {
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE }, argv.join(" "));
  }
  withTempDir((root) => {
    assert.deepEqual(run(["table", "../bell", "--components-dir", root]), { code: 2, stdout: "", stderr: 'connect: not a component name: "../bell"\n' });
    assert.deepEqual(run(["contracts", "bell", "--components-dir", root]), { code: 2, stdout: "", stderr: "connect: no such component: bell\n" });
  });
});

test("table: writes Table.lean from a valid table, says when it is already there, and --check then passes", () => {
  withBell((root, dir) => {
    writeFiles(dir, { "connect/table.json": bellTableJson() });
    runLakefile(["bell", "--write", "--components-dir", root]);
    const at = ["bell", "--components-dir", root];

    assert.deepEqual(run(["table", ...at, "--check"]), { code: 1, stdout: "FAIL table Table.lean is missing: run connect.ts table for this component\n", stderr: "" });
    assert.deepEqual(run(["table", ...at]), {
      code: 0,
      stdout: "ok table wrote bell/Table.lean (3 rows)\nnote: lakefile.toml differs from the generated text; run: node .claude/factory/bin/lakefile.ts bell --write\n",
      stderr: "",
    });
    assert.equal(readFileSync(join(dir, "Table.lean"), "utf8"), BELL_TABLE_LEAN);

    // The lakefile note goes away once the lakefile lists the new module.
    assert.equal(runLakefile(["bell", "--write", "--components-dir", root]).code, 0);
    assert.deepEqual(run(["table", ...at]), { code: 0, stdout: "ok table bell/Table.lean already is the generated text (3 rows)\n", stderr: "" });
    assert.deepEqual(run(["table", ...at, "--check"]), {
      code: 0,
      stdout: "ok table Table.lean is the text connect/table.json generates (3 rows, 2 input columns, 3 output columns, a fallback)\n",
      stderr: "",
    });
  });
});

test("table --check: a stale Table.lean fails and is left as it is; table then repairs it", () => {
  withBell((root, dir) => {
    const stale = BELL_TABLE_LEAN.replace(".ring", ".silent");
    writeFiles(dir, { "connect/table.json": bellTableJson(), "Table.lean": stale });
    const at = ["bell", "--components-dir", root];
    assert.deepEqual(run(["table", ...at, "--check"]), {
      code: 1,
      stdout: "FAIL table Table.lean is not the text connect/table.json generates (first difference at line 34): run connect.ts table for this component\n",
      stderr: "",
    });
    assert.equal(readFileSync(join(dir, "Table.lean"), "utf8"), stale);
    assert.equal(run(["table", ...at]).code, 0);
    assert.equal(readFileSync(join(dir, "Table.lean"), "utf8"), BELL_TABLE_LEAN);
  });
});

test("table: an invalid table writes nothing and leaves an existing Table.lean alone", () => {
  withBell((root, dir) => {
    writeFiles(dir, { "connect/table.json": damaged((table) => ((table.table = 2), (table.rows[0].input.call = "pres"))), "Table.lean": BELL_TABLE_LEAN });
    const outcome = run(["table", "bell", "--components-dir", root]);
    assert.deepEqual(outcome, {
      code: 1,
      stdout:
        'FAIL table connect/table.json: table must be 1 (the version of this format), found 2\nFAIL table connect/table.json: rows[0].input.call must be one of the values of Call (press, noise), found "pres"\n',
      stderr: "",
    });
    assert.equal(readFileSync(join(dir, "Table.lean"), "utf8"), BELL_TABLE_LEAN);
    rmSync(join(dir, "Table.lean"));
    assert.equal(run(["table", "bell", "--components-dir", root]).code, 1);
    assert.equal(existsSync(join(dir, "Table.lean")), false);
  });
});

test("table: no table.json is a failure to generate, and a pass for --check only when there is no Table.lean either", () => {
  withBell((root, dir) => {
    const at = ["bell", "--components-dir", root];
    assert.deepEqual(run(["table", ...at]), { code: 1, stdout: "FAIL table connect/table.json is missing: write the table first, then run this again\n", stderr: "" });
    assert.deepEqual(run(["table", ...at, "--check"]), { code: 0, stdout: "ok table no table (neither connect/table.json nor Table.lean exists)\n", stderr: "" });
    writeFileSync(join(dir, "Table.lean"), BELL_TABLE_LEAN);
    assert.equal(run(["table", ...at, "--check"]).code, 1);
  });
});

test("table: never writes through a symlink", () => {
  withBell((root, dir) => {
    writeFiles(dir, { "connect/table.json": bellTableJson() });
    const target = join(root, "target.lean");
    writeFileSync(target, "untouched");
    symlinkSync(target, join(dir, "Table.lean"));
    assert.deepEqual(run(["table", "bell", "--components-dir", root]), { code: 1, stdout: "FAIL table Table.lean is a symlink\n", stderr: "" });
    assert.equal(readFileSync(target, "utf8"), "untouched");
  });
});

test("contracts: lists every assumption, fails while one has no test or a test names no assumption", () => {
  withBell((root, dir) => {
    const at = ["contracts", "bell", "--components-dir", root];
    assert.deepEqual(run(at).stdout.split("\n"), [
      `FAIL contract Spec.Handler.step: no contract test names this assumption: ${ATOMIC}`,
      `FAIL contract Spec.World.calls: no contract test names this assumption: ${WIRE}`,
      `FAIL contract Spec.World.genuine: no contract test names this assumption: ${GENUINE}`,
      NOTE,
      "CONTRACTS fail (3 problems; 3 assumptions, 0 contract tests)",
      "",
    ]);
    assert.equal(run(at).code, 1);

    writeFiles(dir, {
      "connect/contracts/atomic.test.ts": `// Assumption: ${ATOMIC}\n`,
      "connect/contracts/genuine.test.ts": `// Assumption: ${GENUINE}\n`,
      "connect/contracts/old.test.ts": "// Assumption: the wire delivers each call once.\n",
    });
    assert.deepEqual(run(at), {
      code: 1,
      stdout: [
        `ok contract Spec.Handler.step: connect/contracts/atomic.test.ts: ${ATOMIC}`,
        `FAIL contract Spec.World.calls: no contract test names this assumption: ${WIRE}`,
        `ok contract Spec.World.genuine: connect/contracts/genuine.test.ts: ${GENUINE}`,
        'FAIL contract connect/contracts/old.test.ts: its first line names a sentence that is not an "Assumption:" line of Spec.lean',
        NOTE,
        "CONTRACTS fail (2 problems; 3 assumptions, 2 contract tests)",
        "",
      ].join("\n"),
      stderr: "",
    });

    rmSync(join(dir, "connect/contracts/old.test.ts"));
    writeFiles(dir, { "connect/contracts/wire.test.ts": `// Assumption: ${WIRE}\n` });
    const passed = run(at);
    assert.equal(passed.code, 0);
    assert.equal(passed.stdout.endsWith(`${NOTE}\nCONTRACTS pass (3 assumptions, 3 contract tests)\n`), true);
    assert.equal(passed.stdout.includes(root), false);
  });
});

test("contracts: a Spec.lean that does not follow the grammar fails, with its problems", () => {
  withBell((root, dir) => {
    writeFileSync(join(dir, "Spec.lean"), readFileSync(join(dir, "Spec.lean"), "utf8").replace("/-- Assumption: a press", "/-- Assumption:  a press"));
    const outcome = run(["contracts", "bell", "--components-dir", root]);
    assert.equal(outcome.code, 1);
    assert.match(outcome.stdout, /^FAIL spec Spec\.lean line 45: the sentence starts or ends with a space/);
    assert.match(outcome.stdout, /CONTRACTS fail \(1 problem: the assumptions cannot be read\)\n$/);
  });
});

test("run from the command line: exit codes, and the same bytes whatever the working directory, time zone and locale", () => {
  withBell((root, dir) => {
    writeFiles(dir, { "connect/table.json": bellTableJson(), "Table.lean": BELL_TABLE_LEAN });
    const runs = [
      { cwd: root, env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
      { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
    ];
    const checks = runs.map((options) => spawnSync(process.execPath, [BIN, "table", "bell", "--check", "--components-dir", root], { ...options, encoding: "utf8" }));
    const contracts = runs.map((options) => spawnSync(process.execPath, [BIN, "contracts", "bell", "--components-dir", root], { ...options, encoding: "utf8" }));
    for (const result of checks) {
      assert.equal(result.status, 0);
      assert.equal(result.stdout, "ok table Table.lean is the text connect/table.json generates (3 rows, 2 input columns, 3 output columns, a fallback)\n");
      assert.equal(result.stderr, "");
    }
    for (const result of contracts) assert.equal(result.status, 1);
    assert.equal(contracts[0]?.stdout, contracts[1]?.stdout);
    assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
  });
});
