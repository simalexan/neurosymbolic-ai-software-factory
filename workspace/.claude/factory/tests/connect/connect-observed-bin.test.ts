// `connect.ts observed`: writes Observed.lean from connect/observed.json and factory.json's
// implementation type; with --check, the gate's `observed` check. It runs no production code.
import assert from "node:assert/strict";
import { readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../bin/connect.ts";
import { renderObserved, type ObservedFile } from "../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../src/connect/observed-lean.ts";
import { copyFixture, withTempDir, writeFiles } from "../component/helpers.ts";
import { ALPHA, bellObserved, COMMIT } from "./observed-helpers.ts";

const APPROVAL = `${ALPHA}  components/bell/connect/production/alpha.ts\n`;

function withBell(body: (root: string, dir: string) => void): void {
  withTempDir((root) => body(root, copyFixture("bell", root)));
}

test("observed: writes Observed.lean, then --check passes and names the commit", () => {
  withBell((root, dir) => {
    writeFiles(dir, { "connect/observed.json": renderObserved(bellObserved()), "connect/alpha.sha256": APPROVAL });
    const at = ["bell", "--components-dir", root];
    assert.deepEqual(run(["observed", ...at, "--check"]), { code: 1, stdout: "FAIL observed Observed.lean is missing: run connect.ts observed for this component\n", stderr: "" });
    const written = run(["observed", ...at]);
    assert.equal(written.code, 0, written.stdout);
    assert.equal(written.stdout.split("\n")[0], "ok observed wrote bell/Observed.lean (2 abstract states, 4 rows)");
    assert.match(written.stdout, /^note: lakefile\.toml .*; run: node \.claude\/factory\/bin\/lakefile\.ts bell --write$/m);
    assert.equal(readFileSync(join(dir, "Observed.lean"), "utf8"), renderObservedLean(bellObserved(), "Spec.Handler"));
    const checked = run(["observed", ...at, "--check"]);
    assert.deepEqual(checked, {
      code: 0,
      stdout: `ok observed Observed.lean is the text connect/observed.json generates (2 abstract states, 2 calls, 4 rows, production commit ${COMMIT}); the abstraction is the approved one\n`,
      stderr: "",
    });
    // Already the generated text: written again, the same bytes, and the same answer.
    assert.equal(run(["observed", ...at]).code, 0);
  });
});

test("observed: the file is written and still fails while nobody approved the abstraction; nothing is written for a partial step", () => {
  withBell((root, dir) => {
    const at = ["bell", "--components-dir", root];
    writeFiles(dir, { "connect/observed.json": renderObserved(bellObserved(null)) });
    const written = run(["observed", ...at]);
    assert.equal(written.code, 1);
    assert.deepEqual(written.stdout.split("\n").slice(0, 2), ["ok observed wrote bell/Observed.lean (2 abstract states, 4 rows)", "FAIL observed connect/alpha.sha256 is missing: nobody approved an abstraction"]);

    rmSync(join(dir, "Observed.lean"));
    const partial = structuredClone(bellObserved()) as any;
    partial.rows[3] = { state: 1, call: "noise", throws: "RangeError" };
    writeFiles(dir, { "connect/observed.json": renderObserved(partial as ObservedFile), "connect/alpha.sha256": APPROVAL });
    assert.deepEqual(run(["observed", ...at]), {
      code: 1,
      stdout: "FAIL observed production's step threw on 1 of 4 rows (first: state 1 with call noise, RangeError): a partial step gives no total handler, a finding about production\n",
      stderr: "",
    });
    assert.throws(() => readFileSync(join(dir, "Observed.lean")));
  });
});

test("observed: no observed step, and an Observed.lean that is a symlink, are refused; nothing is written through a link", () => {
  withBell((root, dir) => {
    const at = ["bell", "--components-dir", root];
    assert.deepEqual(run(["observed", ...at]), { code: 1, stdout: "FAIL observed no observed step (neither connect/observed.json nor Observed.lean exists): run the production harness\n", stderr: "" });
    writeFiles(dir, { "connect/observed.json": renderObserved(bellObserved()), "connect/alpha.sha256": APPROVAL });
    const elsewhere = join(root, "elsewhere.lean");
    writeFileSync(elsewhere, "-- not the component's\n");
    symlinkSync(elsewhere, join(dir, "Observed.lean"));
    assert.deepEqual(run(["observed", ...at]), { code: 1, stdout: "FAIL observed Observed.lean is a symlink\n", stderr: "" });
    assert.equal(readFileSync(elsewhere, "utf8"), "-- not the component's\n");
  });
});
