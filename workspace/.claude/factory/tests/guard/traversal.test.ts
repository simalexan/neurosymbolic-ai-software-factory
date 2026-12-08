// The path rules must be exact: every spelling of a frozen file is the frozen file. Each case here
// is a planted way around the guard that the guard must refuse.
import assert from "node:assert/strict";
import { linkSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { worldAt } from "../../src/guard/world.ts";
import { BREAKER, MAIN, READER, WRITER, verdict, withWorkspace, write } from "./helpers.ts";

test("`..` and `.` in a path do not hide a frozen file", () => {
  withWorkspace((f) => {
    const spellings = [
      join(f.workspace, "components/draft/../bell/Spec.lean"),
      `${f.workspace}/components/bell/./Spec.lean`,
      `${f.workspace}/components//bell/Spec.lean`,
      `${f.workspace}/components/bell/Certs/../Spec.lean`,
      `${f.workspace}/../ws/components/bell/Spec.lean`,
      `${f.transient}/../ws/components/bell/Spec.lean`,
    ];
    for (const path of spellings) assert.equal(write(f, path, WRITER, "Edit"), "deny:frozen-file", path);
  });
});

test("a relative path is read from the working directory of the call", () => {
  withWorkspace((f) => {
    assert.equal(write(f, "components/bell/Spec.lean", WRITER), "deny:frozen-file");
    assert.equal(write(f, "Spec.lean", { ...WRITER, cwd: f.bell }), "deny:frozen-file");
    assert.equal(write(f, "./goals.md", { cwd: f.bell }), "deny:frozen-file");
    assert.equal(write(f, "../bell/world.md", { cwd: f.draft }), "deny:frozen-file");
    assert.equal(write(f, "Spec.lean", { ...WRITER, cwd: f.draft }), "none");
    // With no working directory a relative path cannot be placed: an agent is refused, the main session is left to Claude Code.
    assert.equal(write(f, "components/bell/Spec.lean", { ...WRITER, cwd: null }), "deny:agent-unreadable-call");
    assert.equal(write(f, "components/bell/Spec.lean", { cwd: null }), "none");
  });
});

test("another letter case names the same file on a Mac, so it is refused everywhere", () => {
  withWorkspace((f) => {
    assert.equal(write(f, join(f.workspace, "components/bell/SPEC.LEAN"), WRITER), "deny:frozen-file");
    assert.equal(write(f, join(f.workspace, "Components/Bell/spec.lean"), MAIN), "deny:frozen-file");
    assert.equal(write(f, join(f.workspace, "components/bell/Frozen.SHA256"), MAIN), "deny:record-file");
    assert.equal(write(f, join(f.workspace, ".CLAUDE/settings.local.json"), WRITER), "deny:agent-kit-files");
  });
});

test("a symlink that points at a frozen file is refused", () => {
  withWorkspace((f) => {
    const link = join(f.transient, "writer", "bell", "Spec.lean");
    symlinkSync(join(f.bell, "Spec.lean"), link);
    assert.equal(write(f, link, WRITER, "Edit"), "deny:frozen-file");
    assert.equal(write(f, link, MAIN, "Edit"), "deny:frozen-file");

    // A link inside the breaker's own folder is no way out of it.
    const inScratch = join(f.transient, "breaker", "bell", "goals.md");
    symlinkSync(join(f.bell, "goals.md"), inScratch);
    assert.equal(write(f, inScratch, BREAKER), "deny:frozen-file");
    const toDraft = join(f.transient, "breaker", "bell", "Impl.lean");
    symlinkSync(join(f.draft, "Impl.lean"), toDraft);
    assert.equal(write(f, toDraft, BREAKER), "deny:breaker-writes-scratch");

    // A relative link, and a link to a link.
    const relative = join(f.draft, "Shadow.lean");
    symlinkSync("../bell/Spec.lean", relative);
    assert.equal(write(f, relative, WRITER), "deny:frozen-file");
    const second = join(f.root, "second");
    symlinkSync(relative, second);
    assert.equal(write(f, second, WRITER), "deny:frozen-file");
  });
});

test("a linked folder on the way to a frozen file is refused", () => {
  withWorkspace((f) => {
    const folder = join(f.root, "elsewhere");
    symlinkSync(f.bell, folder);
    assert.equal(write(f, join(folder, "Spec.lean"), WRITER), "deny:frozen-file");
    assert.equal(write(f, join(folder, "approval.json"), WRITER), "deny:record-file");
    assert.equal(write(f, join(folder, "Impl.lean"), WRITER), "none");

    // `link/..` is the parent of what the link points at, not of the link.
    mkdirSync(join(f.bell, "Certs"));
    const certs = join(f.root, "certs-link");
    symlinkSync(join(f.bell, "Certs"), certs);
    assert.equal(write(f, `${certs}/../Spec.lean`, WRITER), "deny:frozen-file");

    const kit = join(f.root, "kit-link");
    symlinkSync(join(f.workspace, ".claude"), kit);
    assert.equal(write(f, join(kit, "settings.local.json"), WRITER), "deny:agent-kit-files");
  });
});

test("a hard link to a frozen file is refused", () => {
  withWorkspace((f) => {
    const link = join(f.transient, "writer", "bell", "copy.lean");
    linkSync(join(f.bell, "Spec.lean"), link);
    assert.equal(write(f, link, WRITER, "Edit"), "deny:frozen-file");
    linkSync(join(f.draft, "Spec.lean"), join(f.transient, "writer", "bell", "draft.lean"));
    assert.equal(write(f, join(f.transient, "writer", "bell", "draft.lean"), WRITER, "Edit"), "none");
  });
});

test("a frozen file that was deleted may not be written back, directly or through a dangling link", () => {
  withWorkspace((f) => {
    rmSync(join(f.bell, "world.md"));
    const fresh = worldAt(f.workspace, f.env);
    const again = { ...f, world: fresh };
    assert.equal(write(again, join(f.bell, "world.md"), WRITER), "deny:frozen-file");
    const dangling = join(f.root, "dangling");
    symlinkSync(join(f.bell, "world.md"), dangling);
    assert.equal(write(again, dangling, WRITER), "deny:frozen-file");
  });
});

test("a link loop does not hang the guard or open a way", () => {
  withWorkspace((f) => {
    symlinkSync(join(f.root, "b"), join(f.root, "a"));
    symlinkSync(join(f.root, "a"), join(f.root, "b"));
    assert.equal(write(f, join(f.root, "a", "Spec.lean"), WRITER), "none");
    assert.equal(verdict(f, "Read", { file_path: join(f.root, "a") }, READER), "deny:reader-reads-the-bundle");
  });
});

test("factory-reader: no path leads out of the bundle folder", () => {
  withWorkspace((f) => {
    const readback = join(f.transient, "readback");
    const out = [
      `${readback}/../../ws/components/bell/goals.md`,
      `${readback}/bell/../../breaker/bell/Spec.lean`,
      `${readback}/../readback-notes.md`,
      `${f.transient}/readback-other/Spec.lean`,
    ];
    for (const path of out) assert.equal(verdict(f, "Read", { file_path: path }, READER), "deny:reader-reads-the-bundle", path);
    assert.equal(verdict(f, "Read", { file_path: `${readback}/bell/../bell/Spec.lean` }, READER), "allow:reader-reads-the-bundle");

    // A link inside the bundle folder that points at the person's wording.
    symlinkSync(join(f.bell, "goals.md"), join(readback, "bell", "goals.md"));
    assert.equal(verdict(f, "Read", { file_path: join(readback, "bell", "goals.md") }, READER), "deny:reader-reads-the-bundle");
    symlinkSync(f.bell, join(readback, "linked"));
    assert.equal(verdict(f, "Read", { file_path: join(readback, "linked", "goals.md") }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Grep", { pattern: "x", path: join(readback, "linked") }, READER), "deny:reader-reads-the-bundle");

    // A pattern that can leave the folder it starts in.
    assert.equal(verdict(f, "Glob", { pattern: "../../**/goals.md", path: join(readback, "bell") }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Glob", { pattern: `${f.bell}/*.md`, path: readback }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Grep", { pattern: "x", glob: "../**", path: readback }, READER), "deny:reader-reads-the-bundle");
    assert.equal(verdict(f, "Grep", { pattern: "x", path: 7 }, READER), "deny:reader-reads-the-bundle");
  });
});

test("the transient directory behind a symlink is still the transient directory", () => {
  withWorkspace((f) => {
    // The default, /tmp/lean-factory, sits behind /tmp -> /private/tmp on a Mac.
    const link = join(f.root, "tmp-link");
    symlinkSync(f.transient, link);
    const linked = { ...f, world: worldAt(f.workspace, { ...f.env, FACTORY_TRANSIENT_DIR: link }) };
    for (const base of [link, f.transient]) {
      assert.equal(verdict(linked, "Read", { file_path: join(base, "readback", "bell", "Spec.lean") }, READER), "allow:reader-reads-the-bundle", base);
      assert.equal(write(linked, join(base, "breaker", "bell", "Findings", "A.lean"), BREAKER), "allow:breaker-writes-scratch", base);
      assert.equal(write(linked, join(base, "readback", "bell", "Spec.lean"), WRITER), "deny:agent-kit-files", base);
    }
  });
});

test("a damaged frozen.sha256 does not unfreeze the component", () => {
  withWorkspace((f) => {
    writeFileSync(join(f.bell, "frozen.sha256"), `not a record\n${"A".repeat(64)}  Impl.lean\r\n${"a".repeat(64)}  ../draft/Impl.lean\n`);
    const damaged = { ...f, world: worldAt(f.workspace, f.env) };
    for (const file of ["Spec.lean", "factory.json", "goals.md", "world.md", "Impl.lean"]) {
      assert.equal(write(damaged, join(f.bell, file), WRITER), "deny:frozen-file", file);
    }
    // A line cannot reach out of its own component.
    assert.equal(write(damaged, join(f.draft, "Impl.lean"), WRITER), "none");
  });
});

test("NotebookEdit and MultiEdit are held to the same paths", () => {
  withWorkspace((f) => {
    assert.equal(write(f, join(f.bell, "factory.json"), MAIN, "NotebookEdit"), "deny:frozen-file");
    assert.equal(write(f, join(f.bell, "factory.json"), MAIN, "MultiEdit"), "deny:frozen-file");
    assert.equal(verdict(f, "Write", { file_path: 7 }, WRITER), "deny:agent-unreadable-call");
    assert.equal(verdict(f, "Write", { file_path: "" }, WRITER), "deny:agent-unreadable-call");
    assert.equal(verdict(f, "Write", { file_path: "a\0b" }, WRITER), "deny:agent-unreadable-call");
    assert.equal(verdict(f, "Write", {}, MAIN), "none");
  });
});
