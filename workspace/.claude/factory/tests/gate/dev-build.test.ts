// The developer's build, as far as it goes without Lean: its command line, and that it compiles
// nothing the scan refuses. What it says about files Lean compiles is in tests/lean/gate.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs, run, USAGE } from "../../bin/build.ts";
import { NOT_A_VERDICT } from "../../src/gate/dev-build.ts";
import { copyLayer, treesLeft } from "../lean/gate/harness.ts";

/** A draft component put together from fixture layers: no lakefile.toml, no read-back, no freeze. */
function withDraft(layers: readonly string[], body: (componentsDir: string, dir: string, transient: string) => void): void {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-build-")));
  const before = process.env["FACTORY_TRANSIENT_DIR"];
  process.env["FACTORY_TRANSIENT_DIR"] = join(root, "transient");
  try {
    const dir = join(root, "components", "bell");
    mkdirSync(dir, { recursive: true });
    for (const layer of layers) copyLayer(layer, dir);
    body(join(root, "components"), dir, join(root, "transient"));
  } finally {
    if (before === undefined) delete process.env["FACTORY_TRANSIENT_DIR"];
    else process.env["FACTORY_TRANSIENT_DIR"] = before;
    rmSync(root, { recursive: true, force: true });
  }
}

test("the command line: one component, where it is, and whether the tree is kept; anything else is a usage error", () => {
  assert.deepEqual(parseArgs(["bell"]), { component: "bell", componentsDir: undefined, keep: false });
  assert.deepEqual(parseArgs(["--keep", "bell", "--components-dir", "/x"]), { component: "bell", componentsDir: "/x", keep: true });
  for (const argv of [[], ["bell", "draft"], ["bell", "--paranoid"], ["bell", "--json", "x"], ["bell", "--components-dir"], ["bell", "--keep", "--keep"], ["--components-dir", "/x", "--components-dir", "/y", "bell"]]) {
    assert.equal(parseArgs(argv), null, argv.join(" "));
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE });
  }
});

test("no such component, and a name that is no component name: exit 2 and nothing on stdout", () => {
  withDraft([], (componentsDir) => {
    assert.deepEqual(run(["other", "--components-dir", componentsDir]), { code: 2, stdout: "", stderr: "build: no such component: other\n" });
    assert.deepEqual(run(["../bell", "--components-dir", componentsDir]), { code: 2, stdout: "", stderr: 'build: not a component name: "../bell"\n' });
  });
});

test("planted: a file the scan refuses is not compiled, and the build says it did not start", () => {
  withDraft(["bell", "cases/sorry"], (componentsDir, dir, transient) => {
    const outcome = run(["bell", "--components-dir", componentsDir]);
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stderr, "");
    const lines = outcome.stdout.split("\n");
    assert.match(lines[0] ?? "", /^FAIL scan Verdict\.lean:8:49 sorry /);
    assert.deepEqual(lines.slice(1), ["BUILD not started: the scan refuses a file, and nothing it refuses is compiled", NOT_A_VERDICT, ""]);
    // Nothing was started, nothing is left: no tree, and nothing new in the component folder.
    assert.deepEqual(treesLeft({ root: "", componentsDir, dir, transient, verdictFile: "" }), []);
    assert.equal(existsSync(join(dir, ".lake")) || existsSync(join(dir, "lake-manifest.json")) || existsSync(join(dir, "lakefile.toml")), false);
  });
});

test("every answer ends on the line that says it is no verdict", () => {
  assert.equal(NOT_A_VERDICT, "This is not a verdict: it checks no hash, no statement and no axiom. Run the gate for one.");
  withDraft(["bell", "cases/skip-kernel"], (componentsDir) => {
    const outcome = run(["bell", "--components-dir", componentsDir]);
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stdout.endsWith(`${NOT_A_VERDICT}\n`), true);
    assert.equal(outcome.stdout.includes("VERDICT"), false);
  });
});
