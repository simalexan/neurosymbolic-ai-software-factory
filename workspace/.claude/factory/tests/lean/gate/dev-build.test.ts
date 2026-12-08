// The developer's build on real Lean: a draft that compiles, one that does not, and one with a
// model and certificates. It is no gate: the drafts here have no lakefile.toml, no read-back and
// no freeze, and the build does not ask for any of them.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../../bin/build.ts";
import { NOT_A_VERDICT } from "../../../src/gate/dev-build.ts";
import { copyLayer, treesLeft } from "./harness.ts";

type Draft = { readonly componentsDir: string; readonly dir: string; readonly transient: string };

function withDraft(layers: readonly string[], body: (draft: Draft) => void): void {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-build-")));
  const before = process.env["FACTORY_TRANSIENT_DIR"];
  process.env["FACTORY_TRANSIENT_DIR"] = join(root, "transient");
  try {
    const dir = join(root, "components", "bell");
    mkdirSync(dir, { recursive: true });
    for (const layer of layers) copyLayer(layer, dir);
    body({ componentsDir: join(root, "components"), dir, transient: join(root, "transient") });
  } finally {
    if (before === undefined) delete process.env["FACTORY_TRANSIENT_DIR"];
    else process.env["FACTORY_TRANSIENT_DIR"] = before;
    rmSync(root, { recursive: true, force: true });
  }
}

function left(draft: Draft): string[] {
  return treesLeft({ root: "", componentsDir: draft.componentsDir, dir: draft.dir, transient: draft.transient, verdictFile: "" });
}

test("a draft that compiles: exit 0, the modules named, nothing built in the component folder and no tree left", () => {
  withDraft(["bell"], (draft) => {
    const outcome = run(["bell", "--components-dir", draft.componentsDir]);
    assert.deepEqual(outcome, {
      code: 0,
      stderr: "",
      stdout: [
        "ok scan 6 Lean files, no banned construct",
        "ok build compiled 6 modules in a fresh tree from the files read: Bridge, Impl, Proofs, Spec, Verdict, Wrong; the kit library is not imported",
        "BUILD ok",
        NOT_A_VERDICT,
        "",
      ].join("\n"),
    });
    assert.deepEqual(left(draft), []);
    for (const name of [".lake", "lake-manifest.json", "lakefile.toml", "frozen.sha256"]) assert.equal(existsSync(join(draft.dir, name)), false, name);
  });
});

test("planted: a proof that does not compile: exit 1, with the first error by file, line and column", () => {
  withDraft(["bell"], (draft) => {
    // The theorem of goal 1 now claims the proof of goal 2.
    const verdict = readFileSync(join(draft.dir, "Verdict.lean"), "utf8");
    assert.equal(verdict.includes("goals_hold.1"), true);
    writeFileSync(join(draft.dir, "Verdict.lean"), verdict.replace("goals_hold.1", "goals_hold.2"));
    const outcome = run(["bell", "--components-dir", draft.componentsDir]);
    assert.equal(outcome.code, 1);
    const lines = outcome.stdout.split("\n");
    assert.equal(lines[0], "ok scan 6 Lean files, no banned construct");
    assert.match(lines[1] ?? "", /^FAIL build 1 error; first: Verdict\.lean:[0-9]+:[0-9]+: error: /);
    assert.deepEqual(lines.slice(2), ["BUILD failed", NOT_A_VERDICT, ""]);
    assert.equal(outcome.stdout.includes(draft.transient), false);
    assert.deepEqual(left(draft), []);
  });
});

test("a draft with a model and certificates: every Lean module present is compiled, with the kit library", () => {
  withDraft(["bell", "bell-model"], (draft) => {
    // A file the folder may not hold is not copied, so it is not compiled; the build says so and goes on.
    writeFileSync(join(draft.dir, "Scratch.lean"), "theorem Scratch.wrong : (1 : Nat) = 2 := rfl\n");
    const outcome = run(["bell", "--components-dir", draft.componentsDir]);
    assert.equal(outcome.code, 0, outcome.stdout);
    const lines = outcome.stdout.split("\n");
    assert.equal(lines[0], "note not compiled: a .lean file outside the allowed set: Scratch.lean");
    assert.equal(lines[1], "ok scan 11 Lean files, no banned construct");
    assert.match(lines[2] ?? "", /^ok build compiled 11 modules in a fresh tree from the files read: .*; the kit library with 9 modules$/);
    assert.equal(lines[3], "BUILD ok");
  });
});

test("with --keep the scratch tree stays, and stdout is the same", () => {
  withDraft(["bell"], (draft) => {
    const plain = run(["bell", "--components-dir", draft.componentsDir]);
    const kept = run(["bell", "--components-dir", draft.componentsDir, "--keep"]);
    assert.equal(kept.stdout, plain.stdout);
    const match = /^build: the scratch tree is kept at (.+)\n$/.exec(kept.stderr);
    assert.notEqual(match, null, kept.stderr);
    assert.equal(existsSync(join(match?.[1] ?? "", "ws", "components", "bell", ".lake", "build", "lib", "lean", "Verdict.olean")), true);
  });
});
