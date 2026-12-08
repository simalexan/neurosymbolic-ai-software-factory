import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parseArgs, run } from "../../bin/lakefile.ts";
import { renderLakefile } from "../../src/component/lakefile.ts";
import { withTempDir, writeFiles } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "lakefile.ts");

function component(root: string): string {
  const dir = join(root, "bell");
  writeFiles(dir, { "Spec.lean": "", "Impl.lean": "", "Certs/Q1_all.lean": "", "goals.md": "" });
  return dir;
}

test("usage errors exit 2 and print nothing on stdout", () => {
  for (const argv of [[], ["bell"], ["--check"], ["bell", "--check", "--write"], ["bell", "--check", "--check"], ["bell", "other", "--check"], ["bell", "--fix"], ["bell", "--check", "--components-dir"]]) {
    assert.equal(parseArgs(argv), null, argv.join(" "));
    const outcome = run(argv);
    assert.equal(outcome.code, 2);
    assert.equal(outcome.stdout, "");
    assert.match(outcome.stderr, /^usage: lakefile\.ts <component> --check\|--write \[--components-dir <dir>\]\n$/);
  }
});

test("a name that is not a component name, or names no folder, exits 2", () => {
  withTempDir((root) => {
    assert.deepEqual(run(["../bell", "--check", "--components-dir", root]), { code: 2, stdout: "", stderr: 'lakefile: not a component name: "../bell"\n' });
    assert.deepEqual(run(["bell", "--check", "--components-dir", root]), { code: 2, stdout: "", stderr: "lakefile: no such component: bell\n" });
  });
});

test("--check fails on a missing or different lakefile and passes after --write", () => {
  withTempDir((root) => {
    const dir = component(root);
    assert.deepEqual(run(["bell", "--check", "--components-dir", root]), {
      code: 1,
      stdout: "FAIL lakefile bell/lakefile.toml is missing; to fix it run: node .claude/factory/bin/lakefile.ts bell --write\n",
      stderr: "",
    });
    assert.deepEqual(run(["bell", "--write", "--components-dir", root]), { code: 0, stdout: "ok lakefile bell: wrote lakefile.toml (3 modules)\n", stderr: "" });
    assert.equal(readFileSync(join(dir, "lakefile.toml"), "utf8"), renderLakefile("bell", ["Certs.Q1_all", "Impl", "Spec"]));
    assert.deepEqual(run(["bell", "--check", "--components-dir", root]), { code: 0, stdout: "ok lakefile bell/lakefile.toml is the generated text (3 modules)\n", stderr: "" });
    assert.deepEqual(run(["bell", "--write", "--components-dir", root]), { code: 0, stdout: "ok lakefile bell: lakefile.toml already is the generated text (3 modules)\n", stderr: "" });

    writeFileSync(join(dir, "lakefile.toml"), `${renderLakefile("bell", ["Certs.Q1_all", "Impl", "Spec"])}[leanOptions]\nwarn.sorry = false\n`);
    assert.equal(run(["bell", "--check", "--components-dir", root]).code, 1);
  });
});

test("--check also fails when the folder holds something a build must not see", () => {
  withTempDir((root) => {
    const dir = component(root);
    run(["bell", "--write", "--components-dir", root]);
    // The manifest an in-place build leaves behind is not such a thing: no gate reads or copies it.
    writeFiles(dir, { "lake-manifest.json": "{}" });
    assert.equal(run(["bell", "--check", "--components-dir", root]).code, 0);
    writeFiles(dir, { "lakefile.lean": "" });
    const outcome = run(["bell", "--check", "--components-dir", root]);
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.split("\n"), [
      "ok lakefile bell/lakefile.toml is the generated text (3 modules)",
      "FAIL layout lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): lakefile.lean",
      "",
    ]);
  });
});

test("run from the command line: same bytes whatever the working directory, time zone and locale", () => {
  withTempDir((root) => {
    component(root);
    const runs = [
      { cwd: root, env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
      { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
    ].map((options) => spawnSync(process.execPath, [BIN, "bell", "--check", "--components-dir", root], { ...options, encoding: "utf8" }));
    for (const result of runs) {
      assert.equal(result.status, 1);
      assert.equal(result.stderr, "");
      assert.equal(result.stdout.includes(root), false);
    }
    assert.equal(runs[0]?.stdout, runs[1]?.stdout);
    assert.equal(spawnSync(process.execPath, [BIN, "bell", "--write", "--components-dir", root], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, [BIN, "bell", "--check", "--components-dir", root], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
  });
});
