import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { componentDir, componentsDir, isComponentName, listComponentNames, workspaceRoot } from "../../src/component/workspace.ts";
import { withTempDir } from "./helpers.ts";

test("a component name is lowercase letters and digits in groups joined by single dashes", () => {
  for (const name of ["bell", "payments-webhook", "a1", "2fa", "x", "factory", "a-b-c", "a".repeat(64)]) {
    assert.equal(isComponentName(name), true, name);
  }
});

test("names that could be read as an option, a path or something else are refused", () => {
  const refused = ["", "-a", "a-", "a--b", "A", "Bell", "a_b", "a.b", "a/b", "../x", "..", ".", "a b", " a", "a\n", `a${String.fromCharCode(0xe9)}`, "a".repeat(65), "--check"];
  for (const name of refused) assert.equal(isComponentName(name), false, JSON.stringify(name));
});

test("the workspace root is found from the tooling's own place, not from the working directory", () => {
  const root = workspaceRoot();
  assert.equal(root, resolve(import.meta.dirname, "..", "..", "..", ".."));
  assert.equal(existsSync(join(root, ".claude", "factory", "src", "types.ts")), true);
  const before = process.cwd();
  try {
    process.chdir("/");
    assert.equal(workspaceRoot(), root);
  } finally {
    process.chdir(before);
  }
});

test("the components folder defaults to <root>/components and an override is made absolute", () => {
  assert.equal(componentsDir(), join(workspaceRoot(), "components"));
  assert.equal(componentsDir("some/where"), resolve("some/where"));
  assert.equal(componentDir("bell"), join(workspaceRoot(), "components", "bell"));
  assert.equal(componentDir("bell", "/tmp/elsewhere"), "/tmp/elsewhere/bell");
});

test("componentDir refuses a name that could leave the components folder", () => {
  for (const name of ["../x", "a/b", "", "-rf"]) assert.throws(() => componentDir(name), TypeError, JSON.stringify(name));
});

test("listing components reports what is not a component instead of skipping it", () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, "bell"));
    mkdirSync(join(dir, "alarm-2"));
    mkdirSync(join(dir, "Bad_Name"));
    mkdirSync(join(dir, ".hidden"));
    writeFileSync(join(dir, "notes.txt"), "x");
    const listed = listComponentNames(dir);
    assert.deepEqual(listed.names, ["alarm-2", "bell"]);
    assert.deepEqual(listed.problems, ["components/Bad_Name is not a component name", "components/notes.txt is not a folder"]);
  });
});

test("a components folder that does not exist is a problem, not an empty list", () => {
  withTempDir((dir) => {
    const listed = listComponentNames(join(dir, "nowhere"));
    assert.deepEqual(listed.names, []);
    assert.equal(listed.problems.length, 1);
  });
});
