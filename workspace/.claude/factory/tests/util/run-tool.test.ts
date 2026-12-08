import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTool, toolEnv } from "../../src/util/run-tool.ts";

function leanFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), "lean-"));
  writeFileSync(join(dir, "lean-toolchain"), "leanprover/lean4:v4.36.0\n");
  return dir;
}

test("lean --version through the elan proxy, explicit env and cwd", () => {
  const dir = leanFolder();
  try {
    const r = runTool("lean", ["--version"], { cwd: dir, timeoutMs: 120_000 });
    assert.equal(r.kind, "exited");
    if (r.kind !== "exited") return;
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^Lean \(version 4\.36\.0, /);
    assert.equal(r.stderr, "");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("lake --version", () => {
  const dir = leanFolder();
  try {
    const r = runTool("lake", ["--version"], { cwd: dir, timeoutMs: 120_000 });
    assert.deepEqual(r, { kind: "exited", status: 0, stdout: "Lake version 5.0.0-src+611c117 (Lean version 4.36.0)\n", stderr: "" });
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("lean reports errors on stdout with the path as given, and exits 1", () => {
  const dir = leanFolder();
  try {
    writeFileSync(join(dir, "Bad.lean"), "theorem bad : 1 + 1 = 3 := by decide\n");
    const r = runTool("lean", ["Bad.lean"], { cwd: dir, timeoutMs: 120_000 });
    assert.equal(r.kind, "exited");
    if (r.kind !== "exited") return;
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^Bad\.lean:1:30: error: /);
    assert.ok(!r.stdout.includes(dir), "no absolute path when the argument is relative");
    assert.equal(r.stderr, "");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a folder without lean-toolchain fails (elan has no default toolchain here)", () => {
  const dir = mkdtempSync(join(tmpdir(), "nolean-"));
  try {
    const r = runTool("lean", ["--version"], { cwd: dir, timeoutMs: 120_000 });
    assert.equal(r.kind, "exited");
    if (r.kind !== "exited") return;
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no default toolchain configured/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("the child sees only the allowlisted environment", () => {
  process.env["RECON_MARKER"] = "leaks";
  process.env["ELAN_TOOLCHAIN"] = "should-not-be-seen";
  try {
    const r = runTool(process.execPath, ["-p", "JSON.stringify(Object.keys(process.env).sort())"], { cwd: tmpdir(), timeoutMs: 30_000 });
    assert.equal(r.kind, "exited");
    if (r.kind !== "exited") return;
    const seen = JSON.parse(r.stdout) as string[];
    // macOS adds __CF_USER_TEXT_ENCODING to every process; nothing else may differ from the allowlist.
    assert.deepEqual(seen.filter((k) => k !== "__CF_USER_TEXT_ENCODING"), Object.keys(toolEnv()).sort());
  } finally {
    delete process.env["RECON_MARKER"];
    delete process.env["ELAN_TOOLCHAIN"];
  }
});

test("timeout, missing command, missing cwd, signal and output overflow are distinct results", () => {
  const cwd = tmpdir();
  assert.equal(runTool(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { cwd, timeoutMs: 300 }).kind, "timeout");
  assert.deepEqual(runTool("no-such-binary-xyz", [], { cwd, timeoutMs: 1000 }), { kind: "spawn-error", code: "ENOENT" });
  assert.deepEqual(runTool("lean", [], { cwd: join(cwd, "does-not-exist-xyz"), timeoutMs: 1000 }), { kind: "spawn-error", code: "CWD_NOT_A_DIRECTORY" });
  const killed = runTool(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"], { cwd, timeoutMs: 30_000 });
  assert.equal(killed.kind, "signal");
  assert.deepEqual(runTool(process.execPath, ["-e", "process.stdout.write('y'.repeat(100000))"], { cwd, timeoutMs: 30_000, maxBufferBytes: 1000 }), { kind: "spawn-error", code: "ENOBUFS" });
  assert.deepEqual(runTool(process.execPath, ["-e", "process.exit(3)"], { cwd, timeoutMs: 30_000 }), { kind: "exited", status: 3, stdout: "", stderr: "" });
});
