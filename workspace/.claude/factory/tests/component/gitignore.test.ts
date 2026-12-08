// What the kit's tools and an in-place build leave in a component folder is never committed:
// the workspace's .gitignore names each of them. A lock or a draft in version control would be a
// record nobody wrote, and a committed lake-manifest.json would be read by the next in-place build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { IGNORED_BUILD_FILE } from "../../src/component/closed-world.ts";
import { workspaceRoot } from "../../src/component/workspace.ts";
import { isToolFile } from "../../src/guard/protected-paths.ts";
import { LOCK_FILE } from "../../src/readback/lock.ts";

const lines = readFileSync(join(workspaceRoot(), ".gitignore"), "utf8").split("\n");

test("the workspace's .gitignore lists the build leftovers and the tools' own lock and draft files", () => {
  for (const entry of [".lake/", IGNORED_BUILD_FILE, LOCK_FILE, ".*.draft"]) assert.equal(lines.includes(entry), true, entry);
  assert.equal(LOCK_FILE, ".readback.lock");
  assert.equal(IGNORED_BUILD_FILE, "lake-manifest.json");
});

test("the draft pattern covers the draft of every record, and the guard holds the same files to be the tools' own", () => {
  // `.*.draft` as git reads it: a dot, anything, `.draft`. write-record.ts names a draft `.<record>.draft`.
  const draft = /^\..*\.draft$/;
  for (const record of ["readback.json", "approval.json", "frozen.sha256"]) {
    assert.equal(draft.test(`.${record}.draft`), true, record);
    assert.equal(isToolFile(`.${record}.draft`), true, record);
  }
  assert.equal(isToolFile(LOCK_FILE), true);
  // No pattern here ignores a file a gate reads.
  for (const read of ["Spec.lean", "factory.json", "frozen.sha256", "approval.json", "lakefile.toml", "connect/table.json"]) {
    assert.equal(lines.includes(read) || draft.test(read), false, read);
  }
});
