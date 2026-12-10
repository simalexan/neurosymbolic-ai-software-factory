// The path machinery under the exact rules: every way a path can be read, and how two are compared.
import assert from "node:assert/strict";
import { linkSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { anyInside, everyInside, fold, hasSegment, isInside, pathForms, physical, sameFileOnDisk } from "../../src/guard/path-forms.ts";
import { withWorkspace } from "./helpers.ts";

test("a plain path has one form; dots are folded", () => {
  withWorkspace((f) => {
    assert.deepEqual(pathForms("/", join(f.bell, "Spec.lean")), [join(f.bell, "Spec.lean")]);
    assert.deepEqual(pathForms(f.bell, "Spec.lean"), [join(f.bell, "Spec.lean")]);
    assert.deepEqual(pathForms(f.bell, "./a/../Spec.lean"), [join(f.bell, "Spec.lean")]);
    assert.deepEqual(pathForms(f.bell, "../draft//Impl.lean/"), [join(f.draft, "Impl.lean")]);
    // A path that does not exist is kept as written.
    assert.deepEqual(pathForms(f.root, "no/such/file"), [join(f.root, "no/such/file")]);
    assert.deepEqual(pathForms("/", "/"), ["/"]);
  });
});

test("links are resolved, as text first and as the kernel walks them", () => {
  withWorkspace((f) => {
    mkdirSync(join(f.bell, "Certs"));
    symlinkSync(join(f.bell, "Certs"), join(f.root, "certs"));
    symlinkSync("ws/components", join(f.root, "relative"));
    assert.deepEqual(pathForms("/", join(f.root, "certs", "Q1_all.lean")), [join(f.root, "certs", "Q1_all.lean"), join(f.bell, "Certs", "Q1_all.lean")]);
    // As text, `certs/..` is the root folder. For the kernel it is the folder above what the link points at.
    assert.deepEqual(pathForms("/", `${f.root}/certs/../Spec.lean`), [join(f.root, "Spec.lean"), join(f.bell, "Spec.lean")]);
    assert.equal(physical(join(f.root, "relative", "bell", "Spec.lean")), join(f.bell, "Spec.lean"));
    // A dangling link is followed to where it would write.
    symlinkSync(join(f.bell, "not-yet.lean"), join(f.root, "dangling"));
    assert.equal(physical(join(f.root, "dangling")), join(f.bell, "not-yet.lean"));
    // A loop ends; the kernel refuses such a path anyway.
    symlinkSync(join(f.root, "loop-b"), join(f.root, "loop-a"));
    symlinkSync(join(f.root, "loop-a"), join(f.root, "loop-b"));
    assert.ok(physical(join(f.root, "loop-a", "x")).startsWith(f.root));
  });
});

test("comparison ignores letter case and Unicode composition, and respects folder borders", () => {
  assert.equal(fold("/A/Spec.LEAN"), "/a/spec.lean");
  assert.equal(fold("/café"), fold("/café"));
  assert.ok(isInside("/a/b/c", "/a/b"));
  assert.ok(isInside("/a/b", "/a/b"));
  assert.ok(isInside("/A/B/c", "/a/b"));
  assert.ok(isInside("/a", "/"));
  assert.ok(!isInside("/a/bc", "/a/b"));
  assert.ok(!isInside("/a", "/a/b"));
  assert.ok(anyInside(["/x", "/a/b/c"], ["/a/b"]));
  assert.ok(!everyInside(["/x", "/a/b/c"], ["/a/b"]));
  assert.ok(everyInside(["/a/b/c", "/p/q"], ["/a/b", "/p"]));
  assert.ok(!everyInside([], ["/a"]));
  assert.ok(hasSegment("/home/x/.Claude/settings.json", ".claude"));
  assert.ok(!hasSegment("/home/x/.claude-backup/settings.json", ".claude"));
});

test("two names of one file on disk are one file", () => {
  withWorkspace((f) => {
    const spec = join(f.bell, "Spec.lean");
    linkSync(spec, join(f.root, "hard"));
    symlinkSync(spec, join(f.root, "soft"));
    writeFileSync(join(f.root, "copy"), "namespace Spec\nend Spec\n");
    assert.ok(sameFileOnDisk(join(f.root, "hard"), spec));
    assert.ok(sameFileOnDisk(join(f.root, "soft"), spec));
    assert.ok(!sameFileOnDisk(join(f.root, "copy"), spec));
    assert.ok(!sameFileOnDisk(join(f.root, "missing"), spec));
  });
});
