// Which files count as frozen and which as records, read from the components folder.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathForms } from "../../src/guard/path-forms.ts";
import { RECORD_FILES, frozenPathsOf, isToolFile, readProtectedPaths } from "../../src/guard/protected-paths.ts";
import { freeze, withWorkspace, writeFiles } from "./helpers.ts";

test("a component is frozen when it holds a frozen.sha256; its frozen files are the ones the record lists", () => {
  withWorkspace((f) => {
    assert.deepEqual(frozenPathsOf(f.bell), ["Spec.lean", "factory.json", "goals.md", "world.md"]);
    assert.deepEqual(frozenPathsOf(f.draft), []);
    assert.deepEqual(frozenPathsOf(join(f.workspace, "components", "missing")), []);
    assert.deepEqual(RECORD_FILES, ["frozen.sha256", "approval.json", "readback.json", "rows.json"]);
  });
});

test("the protected files: the frozen ones of every frozen component, the four records of every component with the lock and drafts of the tools that write them, and the two tool outputs of the observed step", () => {
  withWorkspace((f) => {
    const paths = readProtectedPaths(f.workspace, join(f.workspace, "components"));
    assert.deepEqual(
      paths.files.map((file) => `${file.kind} ${file.shown}${file.exists ? "" : " (absent)"}`),
      [
        "frozen components/bell/Spec.lean",
        "frozen components/bell/factory.json",
        "frozen components/bell/goals.md",
        "frozen components/bell/world.md",
        "record components/bell/frozen.sha256",
        "record components/bell/approval.json",
        "record components/bell/readback.json (absent)",
        "record components/bell/rows.json (absent)",
        "record components/bell/.readback.lock (absent)",
        "record components/bell/.frozen.sha256.draft (absent)",
        "record components/bell/.approval.json.draft (absent)",
        "record components/bell/.readback.json.draft (absent)",
        "record components/bell/.rows.json.draft (absent)",
        "output components/bell/connect/observed.json (absent)",
        "output components/bell/Observed.lean (absent)",
        "record components/draft/frozen.sha256 (absent)",
        "record components/draft/approval.json (absent)",
        "record components/draft/readback.json (absent)",
        "record components/draft/rows.json (absent)",
        "record components/draft/.readback.lock (absent)",
        "record components/draft/.frozen.sha256.draft (absent)",
        "record components/draft/.approval.json.draft (absent)",
        "record components/draft/.readback.json.draft (absent)",
        "record components/draft/.rows.json.draft (absent)",
        "output components/draft/connect/observed.json (absent)",
        "output components/draft/Observed.lean (absent)",
      ],
    );
    assert.deepEqual(paths.named(pathForms("/", join(f.draft, "connect", "observed.json"))), { kind: "output", shown: "components/draft/connect/observed.json" });
    assert.deepEqual(paths.named(pathForms("/", join(f.bell, "Observed.lean"))), { kind: "output", shown: "components/bell/Observed.lean" });
    assert.equal(paths.named(pathForms("/", join(f.bell, "ObservedProofs.lean"))), null);
    assert.equal(paths.named(pathForms("/", join(f.bell, "connect", "alpha.sha256"))), null);
    assert.deepEqual(paths.named(pathForms("/", join(f.bell, "Spec.lean"))), { kind: "frozen", shown: "components/bell/Spec.lean" });
    assert.deepEqual(paths.named(pathForms("/", join(f.draft, "readback.json"))), { kind: "record", shown: "components/draft/readback.json" });
    assert.deepEqual(paths.named(pathForms("/", join(f.workspace, "components", "later", "approval.json"))), { kind: "record", shown: "components/later/approval.json" });
    // Any draft of the tools, also one no record is named after, and the lock of a folder that does not exist yet.
    assert.deepEqual(paths.named(pathForms("/", join(f.draft, ".anything.draft"))), { kind: "record", shown: "components/draft/.anything.draft" });
    assert.deepEqual(paths.named(pathForms("/", join(f.workspace, "components", "later", ".readback.lock"))), { kind: "record", shown: "components/later/.readback.lock" });
    assert.equal(isToolFile(".readback.lock") && isToolFile(".READBACK.LOCK") && isToolFile(".readback.json.draft"), true);
    assert.equal(isToolFile("readback.lock") || isToolFile(".draft") || isToolFile("Impl.draft") || isToolFile(".readback.lock.bak"), false);
    assert.equal(paths.named(pathForms("/", join(f.bell, "Impl.lean"))), null);
    assert.equal(paths.named(pathForms("/", join(f.draft, "Spec.lean"))), null);
    assert.equal(paths.named(pathForms("/", join(f.workspace, "frozen.sha256"))), null);
    // A folder is "under" protection when a protected file that exists lies inside it.
    assert.deepEqual(paths.under(pathForms("/", f.bell)), { kind: "frozen", shown: "components/bell/Spec.lean" });
    assert.deepEqual(paths.under(pathForms("/", f.workspace)), { kind: "frozen", shown: "components/bell/Spec.lean" });
    assert.equal(paths.under(pathForms("/", f.draft)), null);
  });
});

test("a freeze that lists more files protects them; a second frozen component is seen", () => {
  withWorkspace((f) => {
    writeFiles(f.draft, { "frozen.sha256": `${"0".repeat(64)}  Impl.lean\n${"1".repeat(64)}  Spec.lean\n${"2".repeat(64)}  factory.json\n${"3".repeat(64)}  goals.md\n${"4".repeat(64)}  world.md\n` });
    assert.deepEqual(frozenPathsOf(f.draft), ["Impl.lean", "Spec.lean", "factory.json", "goals.md", "world.md"]);
    const paths = readProtectedPaths(f.workspace, join(f.workspace, "components"));
    assert.deepEqual(paths.named(pathForms("/", join(f.draft, "Impl.lean"))), { kind: "frozen", shown: "components/draft/Impl.lean" });
  });
});

test("a record that cannot be read as written still freezes: the four goal files, and every line that still names a path", () => {
  withWorkspace((f) => {
    for (const damaged of ["", "garbage\n", `${"a".repeat(64)}  Wrong.lean`, `${"A".repeat(64)} *Wrong.lean\r\n`]) {
      writeFileSync(join(f.bell, "frozen.sha256"), damaged);
      const paths = frozenPathsOf(f.bell);
      for (const required of ["Spec.lean", "factory.json", "goals.md", "world.md"]) assert.ok(paths.includes(required), `${JSON.stringify(damaged)} lost ${required}`);
      if (damaged.includes("Wrong.lean")) assert.ok(paths.includes("Wrong.lean"), JSON.stringify(damaged));
    }
    // The record replaced by a folder or by a link: still frozen.
    rmSync(join(f.bell, "frozen.sha256"));
    mkdirSync(join(f.bell, "frozen.sha256"));
    assert.deepEqual(frozenPathsOf(f.bell), ["Spec.lean", "factory.json", "goals.md", "world.md"]);
    rmSync(join(f.bell, "frozen.sha256"), { recursive: true });
    symlinkSync("/dev/null", join(f.bell, "frozen.sha256"));
    assert.deepEqual(frozenPathsOf(f.bell), ["Spec.lean", "factory.json", "goals.md", "world.md"]);
  });
});

test("odd entries of components/ do not break the listing, and a linked component folder is still protected", () => {
  withWorkspace((f) => {
    writeFileSync(join(f.workspace, "components", "README.md"), "x\n");
    mkdirSync(join(f.workspace, "components", "Not A Name"));
    const real = join(f.root, "real-component");
    writeFiles(real, { "Spec.lean": "", "factory.json": "{}", "goals.md": "", "world.md": "" });
    freeze(real);
    symlinkSync(real, join(f.workspace, "components", "linked"));
    const paths = readProtectedPaths(f.workspace, join(f.workspace, "components"));
    assert.deepEqual(paths.named(pathForms("/", join(real, "Spec.lean"))), { kind: "frozen", shown: "components/linked/Spec.lean" });
    assert.deepEqual(paths.named(pathForms("/", join(f.workspace, "components", "Not A Name", "approval.json"))), { kind: "record", shown: "components/Not A Name/approval.json" });
    // No components folder at all: nothing is protected, and nothing throws.
    assert.deepEqual(readProtectedPaths(f.root, join(f.root, "no-components")).files, []);
  });
});
