// The gate's command line where it answers without running anything: usage errors and
// components that are not there. Exit code 2, nothing on stdout, no verdict file.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../bin/gate.ts";
import { USAGE } from "../../src/gate/args.ts";

function withDir(body: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "factory-gate-bin-"));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a wrong command line prints the usage and exits 2", () => {
  for (const argv of [[], ["proof"], ["verify", "bell"], ["proof", "bell", "--no-scan"], ["proof", "bell", "--json"]]) {
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE }, argv.join(" "));
  }
  assert.equal(USAGE, "usage: gate.ts <proof|evidence|connect> <component> [--paranoid] [--json <file>] [--components-dir <dir>] [--keep]\n");
});

test("a name that is not a component name is refused before any path is built from it", () => {
  withDir((dir) => {
    for (const name of ["../bell", "Bell", "bell/..", "", "a b"]) {
      const outcome = run(["proof", name, "--components-dir", dir]);
      assert.equal(outcome.code, 2, name);
      assert.equal(outcome.stdout, "");
    }
    assert.equal(run(["proof", "../bell", "--components-dir", dir]).stderr, 'gate: not a component name: "../bell"\n');
  });
});

test("a component that is not there, or is a symlink, exits 2 and writes no verdict", () => {
  withDir((dir) => {
    const json = join(dir, "verdict.json");
    assert.deepEqual(run(["proof", "bell", "--components-dir", dir, "--json", json]), { code: 2, stdout: "", stderr: "gate: no such component: bell\n" });
    mkdirSync(join(dir, "real"));
    symlinkSync(join(dir, "real"), join(dir, "linked"));
    assert.equal(run(["evidence", "linked", "--components-dir", dir, "--json", json]).stderr, "gate: no such component: linked\n");
    assert.equal(existsSync(json), false);
  });
});

test("a gate that cannot make its temporary tree prints no verdict and exits 2", () => {
  withDir((dir) => {
    mkdirSync(join(dir, "components", "bell"), { recursive: true });
    writeFileSync(join(dir, "not-a-folder"), "x\n");
    const before = process.env["FACTORY_TRANSIENT_DIR"];
    process.env["FACTORY_TRANSIENT_DIR"] = join(dir, "not-a-folder", "transient");
    try {
      const json = join(dir, "verdict.json");
      const outcome = run(["proof", "bell", "--components-dir", join(dir, "components"), "--json", json]);
      assert.equal(outcome.code, 2);
      assert.equal(outcome.stdout, "");
      assert.match(outcome.stderr, /^gate: could not run: /);
      assert.equal(existsSync(json), false);
    } finally {
      if (before === undefined) delete process.env["FACTORY_TRANSIENT_DIR"];
      else process.env["FACTORY_TRANSIENT_DIR"] = before;
    }
  });
});
