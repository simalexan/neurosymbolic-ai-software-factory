import assert from "node:assert/strict";
import { test } from "node:test";
import { elanHome, hermeticEnv } from "../../src/gate/hermetic.ts";
import { LAKE_VERSION_LINE, LEAN_COMMIT, TOOLCHAIN, TOOLCHAIN_FILE_TEXT } from "../../src/gate/pins.ts";
import { leanVersionOf, pinFileProblems, toolchainFolder, toolchainProblems } from "../../src/gate/toolchain.ts";

const LEAN = `Lean (version 4.36.0, arm64-apple-darwin24.6.0, commit ${LEAN_COMMIT}, Release)`;
const GOOD = { fileText: TOOLCHAIN_FILE_TEXT, leanVersion: LEAN, lakeVersion: LAKE_VERSION_LINE };

test("the pinned toolchain passes, on any platform triple", () => {
  assert.deepEqual(toolchainProblems(GOOD), []);
  assert.deepEqual(toolchainProblems({ ...GOOD, leanVersion: `Lean (version 4.36.0, x86_64-unknown-linux-gnu, commit ${LEAN_COMMIT}, Release)` }), []);
  assert.equal(TOOLCHAIN_FILE_TEXT, "leanprover/lean4:v4.36.0\n");
});

test("planted: every other lean-toolchain text is refused, also one that only differs in its last byte", () => {
  for (const text of ["leanprover/lean4:v4.36.0", "leanprover/lean4:v4.36.0\n\n", "leanprover/lean4:v4.36.0\r\n", "leanprover/lean4:v4.37.0\n", " leanprover/lean4:v4.36.0\n", "leanprover/lean4:stable\n", ""]) {
    assert.deepEqual(pinFileProblems(text), ['lean-toolchain is not exactly "leanprover/lean4:v4.36.0" and a newline'], JSON.stringify(text));
  }
  assert.deepEqual(pinFileProblems(null), ["lean-toolchain cannot be read"]);
});

test("planted: another version, another commit and another Lake are each named", () => {
  assert.deepEqual(toolchainProblems({ ...GOOD, leanVersion: LEAN.replace("4.36.0", "4.35.0") }), ['lean --version does not start with "Lean (version 4.36.0, "']);
  assert.deepEqual(toolchainProblems({ ...GOOD, leanVersion: LEAN.replace(LEAN_COMMIT, "0".repeat(40)) }), [`lean --version does not name commit ${LEAN_COMMIT}`]);
  assert.deepEqual(toolchainProblems({ ...GOOD, lakeVersion: "Lake version 5.0.0-src+0000000 (Lean version 4.36.0)" }), [`lake --version is not "${LAKE_VERSION_LINE}"`]);
  assert.deepEqual(toolchainProblems({ fileText: TOOLCHAIN_FILE_TEXT, leanVersion: null, lakeVersion: null }), [`lean of ${TOOLCHAIN} did not answer --version`, `lake of ${TOOLCHAIN} did not answer --version`]);
});

test("the verdict's lean field is the version lean itself printed", () => {
  assert.equal(leanVersionOf(LEAN), "4.36.0");
  assert.equal(leanVersionOf("Lean (version 4.37.0-rc1, x, commit y, Release)"), "4.37.0-rc1");
  assert.equal(leanVersionOf(null), "unknown");
  assert.equal(leanVersionOf("something else"), "unknown");
});

test("the toolchain's folder under ELAN_HOME is the one elan uses", () => {
  assert.equal(toolchainFolder("/home/u/.elan"), "/home/u/.elan/toolchains/leanprover--lean4---v4.36.0");
});

test("a child process sees exactly eight variables, none of them inherited", () => {
  const env = hermeticEnv({ elanHome: "/home/u/.elan", home: "/tree/home", lakeCache: "/tree/lake-cache" });
  assert.deepEqual(env, {
    HOME: "/tree/home",
    ELAN_HOME: "/home/u/.elan",
    PATH: "/home/u/.elan/bin:/usr/bin:/bin",
    LAKE_CACHE_DIR: "/tree/lake-cache",
    LAKE_ARTIFACT_CACHE: "false",
    LAKE_NO_CACHE: "true",
    LC_ALL: "C",
    TZ: "UTC",
  });
  const withPath = hermeticEnv({ elanHome: "/e", home: "/h", lakeCache: "/c" }, { LEAN_SYSROOT: "/t", LEAN_PATH: "/t/lib/lean:/b" });
  assert.equal(Object.keys(withPath).length, 10);
  assert.equal(withPath["LEAN_PATH"], "/t/lib/lean:/b");
});

test("ELAN_HOME is taken from the environment only when it is an absolute path", () => {
  assert.equal(elanHome({ ELAN_HOME: "/opt/elan" }), "/opt/elan");
  assert.equal(elanHome({ ELAN_HOME: "relative/elan" }).endsWith("/.elan"), true);
  assert.equal(elanHome({}).endsWith("/.elan"), true);
});
