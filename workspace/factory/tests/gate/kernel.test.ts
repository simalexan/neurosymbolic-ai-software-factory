// The kernel re-check with a stand-in for elan: which module is reported, in what words, and that
// nothing is tried twice. The real leanchecker is asked in tests/lean/gate.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { exportLibrary, exportLibraryIn, runExporter } from "../../src/gate/kernel-independent.ts";
import { runKernel } from "../../src/gate/kernel.ts";
import { createTree, hermeticOf } from "../../src/gate/tree.ts";
import type { Check } from "../../src/types.ts";

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "kernel-test-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

const same = (text: string): string => text;

/** An ELAN_HOME whose elan is this script. It is started as `elan run <toolchain> <program> <argument>...`. */
function elanThat(body: string): string {
  const home = mkdtempSync(join(scratch, "elan-"));
  mkdirSync(join(home, "bin"));
  writeFileSync(join(home, "bin", "elan"), `#!/bin/sh\n${body}\n`);
  chmodSync(join(home, "bin", "elan"), 0o755);
  return home;
}

/** Runs the check over `modules`; `body` sees the module's name as $5. `started` are the modules it was started for. */
function kernelWith(body: string, modules: readonly string[]): { check: Check; started: string[] } {
  const tree = createTree(mkdtempSync(join(scratch, "run-")), "sample");
  const log = join(tree.root, "started");
  const elan = elanThat(`echo "$5" >> '${log}'\n${body}`);
  const check = runKernel(tree, hermeticOf(tree, elan), "/sysroot", modules, same);
  return { check, started: readFileSync(log, "utf8").trim().split("\n").sort() };
}

const SIX = ["F", "C", "A", "E", "B", "D"];

test("every module accepted: one line, whatever order the modules came in", () => {
  const { check, started } = kernelWith('echo "replaying $5"', SIX);
  assert.deepEqual(check, { id: "kernel", ok: true, detail: "leanchecker replayed every declaration of the 6 component modules, one process each; Lean's kernel accepted them all" });
  assert.deepEqual(started, ["A", "B", "C", "D", "E", "F"]);
});

test("planted: of two rejected modules the first by name is reported, also when it ends last", () => {
  const { check } = kernelWith('case "$5" in B) sleep 1; echo "uncaught exception: B is wrong" >&2; exit 1;; E) echo "uncaught exception: E is wrong" >&2; exit 1;; *) echo "replaying $5";; esac', SIX);
  assert.deepEqual(check, { id: "kernel", ok: false, detail: "Lean's kernel rejected module B: B is wrong" });
});

test("planted: a killed process is red, and it is not started again", () => {
  const { check, started } = kernelWith('if [ "$5" = D ]; then kill -9 $$; fi; echo "replaying $5"', SIX);
  assert.deepEqual(check, { id: "kernel", ok: false, detail: "leanchecker on module D was stopped by SIGKILL" });
  assert.deepEqual(started, ["A", "B", "C", "D", "E", "F"]);
});

test("planted: a module that says nothing, or replays more than itself, is red", () => {
  assert.equal(kernelWith('[ "$5" = C ] || echo "replaying $5"', SIX).check.detail, "leanchecker, asked for module C, replayed: nothing");
  assert.equal(kernelWith('echo "replaying $5"; if [ "$5" = C ]; then echo "replaying C.Sub"; fi', SIX).check.detail, "leanchecker, asked for module C, replayed: C, C.Sub");
});

test("the exporter stops on a panic, and gets the compiled library before --run or not at all", () => {
  const tree = createTree(mkdtempSync(join(scratch, "run-")), "sample");
  const hermetic = hermeticOf(tree, elanThat('shift 2; echo "$LEAN_ABORT_ON_PANIC $*"'));
  const said = (library: string | null): string => {
    const result = runExporter(tree, hermetic, "/sysroot", "/out.ndjson", ["Spec", "Proofs"], library);
    return result.kind === "exited" ? result.stdout : result.kind;
  };
  const rest = `--run ${join(tree.helper, "OwnExport.lean")} /out.ndjson Spec Proofs\n`;
  assert.equal(said(null), `1 lean ${rest}`);
  assert.equal(said("/lib.so"), `1 lean --load-dynlib=/lib.so ${rest}`);
});

test("the compiled library is used where the toolchain holds it, and only there", () => {
  const sysroot = mkdtempSync(join(scratch, "sysroot-"));
  assert.equal(exportLibraryIn(sysroot, "linux"), null);
  const library = exportLibrary(sysroot, "linux");
  mkdirSync(join(sysroot, "lib", "lean"), { recursive: true });
  writeFileSync(library, "");
  assert.equal(exportLibraryIn(sysroot, "linux"), library);
  assert.equal(exportLibraryIn(sysroot, "darwin"), null);
});
