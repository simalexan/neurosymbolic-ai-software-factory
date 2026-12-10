import assert from "node:assert/strict";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { classifyPath, mayBeFrozen } from "../../src/component/closed-world.ts";
import { caseTwins, listComponentFiles } from "../../src/component/files.ts";
import { REQUIRED_FROZEN } from "../../src/component/manifest.ts";
import { componentModules, frozenModules } from "../../src/component/modules.ts";
import { assertClearLines, withTempDir, writeFiles } from "./helpers.ts";

const FROZEN = { frozen: REQUIRED_FROZEN };

/** One of every file a component may hold. */
const EVERYTHING: Readonly<Record<string, string>> = {
  "goals.md": "",
  "world.md": "",
  "factory.json": "",
  "Spec.lean": "",
  "frozen.sha256": "",
  "approval.json": "",
  "readback.json": "",
  "Bridge.lean": "",
  "Impl.lean": "",
  "Proofs.lean": "",
  "Verdict.lean": "",
  "Wrong.lean": "",
  "wrong.json": "",
  "Model.lean": "",
  "model.json": "",
  "tools/model.ts": "",
  "Table.lean": "",
  "Certs/Q1_all.lean": "",
  "Certs/Q1_dedupe.lean": "",
  "evidence.json": "",
  "connect/table.json": "",
  "connect/contracts/stripe-repeats.test.ts": "",
  "lakefile.toml": "",
  "REPORT.md": "",
};

test("every allowed file is listed with its class and its Lean module, sorted by path", () => {
  withTempDir((dir) => {
    writeFiles(dir, EVERYTHING);
    const { files, problems } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(problems, []);
    assert.deepEqual(
      files.map((file) => `${file.path} ${file.kind} ${file.leanModule ?? "-"}`),
      [
        "Bridge.lean written Bridge",
        "Certs/Q1_all.lean generated Certs.Q1_all",
        "Certs/Q1_dedupe.lean generated Certs.Q1_dedupe",
        "Impl.lean written Impl",
        "Model.lean written Model",
        "Proofs.lean written Proofs",
        "REPORT.md generated -",
        "Spec.lean frozen Spec",
        "Table.lean generated Table",
        "Verdict.lean written Verdict",
        "Wrong.lean written Wrong",
        "approval.json record -",
        "connect/contracts/stripe-repeats.test.ts written -",
        "connect/table.json written -",
        "evidence.json generated -",
        "factory.json frozen -",
        "frozen.sha256 record -",
        "goals.md frozen -",
        "lakefile.toml generated -",
        "model.json written -",
        "readback.json record -",
        "tools/model.ts written -",
        "world.md frozen -",
        "wrong.json written -",
      ],
    );
    assert.deepEqual(componentModules(files, "proof"), ["Bridge", "Impl", "Proofs", "Spec", "Table", "Verdict", "Wrong"]);
    assert.deepEqual(componentModules(files, "evidence"), ["Bridge", "Certs.Q1_all", "Certs.Q1_dedupe", "Impl", "Model", "Proofs", "Spec", "Table", "Verdict", "Wrong"]);
    assert.deepEqual(frozenModules(files), ["Spec"]);
  });
});

test("a gate compiles only the modules whose files exist", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "Impl.lean": "", "Certs/Q1_all.lean": "", "goals.md": "" });
    const { files } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(componentModules(files, "proof"), ["Impl", "Spec"]);
    assert.deepEqual(componentModules(files, "evidence"), ["Certs.Q1_all", "Impl", "Spec"]);
    assert.deepEqual(componentModules([], "evidence"), []);
  });
});

test("a file the manifest freezes is reported as frozen, when it is one that can be frozen", () => {
  withTempDir((dir) => {
    writeFiles(dir, EVERYTHING);
    const { files, problems } = listComponentFiles(dir, { frozen: [...REQUIRED_FROZEN, "model.json", "Model.lean", "lakefile.toml", "frozen.sha256"] });
    assert.deepEqual(problems, []);
    const kindOf = (path: string): string | undefined => files.find((file) => file.path === path)?.kind;
    assert.equal(kindOf("model.json"), "frozen");
    assert.equal(kindOf("Model.lean"), "frozen");
    assert.equal(kindOf("lakefile.toml"), "generated");
    assert.equal(kindOf("frozen.sha256"), "record");
    // Frozen by hash, and still a file a writer wrote: to the auditor the frozen modules are the
    // goal files by their place. A module that factory.json freezes besides keeps the checks a
    // written module gets (its flags, its extension tables), and no approved statement may be declared in it.
    assert.deepEqual(frozenModules(files), ["Spec"]);
    assert.deepEqual(frozenModules(files.filter((file) => file.path !== "Spec.lean")), []);
  });
});

test(".lake and other dot-entries are ignored, whatever they hold", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", ".lake/build/lib/lean/Spec.olean": "", ".lake/lakefile.lean": "", ".gitignore": "", ".DS_Store": "", ".vscode/settings.json": "" });
    symlinkSync(join(dir, "Spec.lean"), join(dir, ".link"));
    assert.deepEqual(listComponentFiles(dir, FROZEN), { files: [{ path: "Spec.lean", kind: "frozen", leanModule: "Spec" }], problems: [] });
  });
});

test("lake-manifest.json in the component folder is ignored like .lake, whatever it is; anywhere deeper it is an unknown file", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "lake-manifest.json": '{"packages": [{"name": "factory", "dir": "/somewhere/else"}]}' });
    assert.deepEqual(listComponentFiles(dir, FROZEN), { files: [{ path: "Spec.lean", kind: "frozen", leanModule: "Spec" }], problems: [] });
    // Never read, so it does not matter what it is: a link is passed over unread too.
    rmSync(join(dir, "lake-manifest.json"));
    symlinkSync(join(dir, "Spec.lean"), join(dir, "lake-manifest.json"));
    assert.deepEqual(listComponentFiles(dir, FROZEN).problems, []);
    // Lake writes the file next to the lakefile and nowhere else.
    writeFiles(dir, { "Certs/lake-manifest.json": "{}", "tools/lake-manifest.json": "{}" });
    assert.deepEqual(listComponentFiles(dir, FROZEN).problems, ["unknown file: Certs/lake-manifest.json", "unknown file: tools/lake-manifest.json"]);
    // It cannot be frozen, so no manifest can make a gate read it.
    assert.equal(classifyPath("lake-manifest.json"), null);
    assert.equal(mayBeFrozen("lake-manifest.json"), false);
  });
});

test("the planted files that change what a build means are each named", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "lakefile.lean": "", "lean-toolchain": "", "Certs/lean-toolchain": "", "tools/lakefile.lean": "" });
    const { files, problems } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(files.map((file) => file.path), ["Spec.lean"]);
    assert.deepEqual(problems, [
      "a component has no lean-toolchain (the only one is the workspace's): Certs/lean-toolchain",
      "lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): lakefile.lean",
      "a component has no lean-toolchain (the only one is the workspace's): lean-toolchain",
      "lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): tools/lakefile.lean",
    ]);
  });
});

test("a .lean file outside the allowed set is a problem and is not listed", () => {
  withTempDir((dir) => {
    writeFiles(dir, {
      "Spec.lean": "",
      "Helper.lean": "",
      "spec2.lean": "",
      "Certs/notes.lean": "",
      "Certs/Q1_all_extra.lean": "",
      "Certs/1x_all.lean": "",
      "tools/Tool.lean": "",
      "connect/Table.lean": "",
    });
    const { files, problems } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(files.map((file) => file.path), ["Spec.lean"]);
    assert.deepEqual(problems, [
      "a .lean file outside the allowed set: Certs/1x_all.lean",
      "a .lean file outside the allowed set: Certs/Q1_all_extra.lean",
      "a .lean file outside the allowed set: Certs/notes.lean",
      "a .lean file outside the allowed set: Helper.lean",
      "a .lean file outside the allowed set: connect/Table.lean",
      "a .lean file outside the allowed set: spec2.lean",
      "a .lean file outside the allowed set: tools/Tool.lean",
    ]);
    assert.deepEqual(componentModules(files, "evidence"), ["Spec"]);
  });
});

test("unknown files and folders are problems; an unknown folder is reported once and not entered", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "README.md": "", "notes.txt": "", "Spec/Extra.lean": "", "scratch/a/b/c.txt": "", "tools/helper.ts": "", "connect/contracts/readme.md": "", "connect/contracts/x.ts": "" });
    mkdirSync(join(dir, "empty"));
    const { problems } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(problems, [
      "unknown file: README.md",
      "unknown folder: Spec/",
      "unknown file: connect/contracts/readme.md",
      "unknown file: connect/contracts/x.ts",
      "unknown folder: empty/",
      "unknown file: notes.txt",
      "unknown folder: scratch/",
      "unknown file: tools/helper.ts",
    ]);
  });
});

test("a symlink is a problem wherever it is and whatever it is called", () => {
  withTempDir((dir) => {
    const outside = join(dir, "outside");
    const component = join(dir, "component");
    writeFiles(outside, { "Real.lean": "", "certs/Q1_all.lean": "" });
    writeFiles(component, { "goals.md": "", "tools/model.ts": "" });
    symlinkSync(join(outside, "Real.lean"), join(component, "Spec.lean"));
    symlinkSync(join(outside, "certs"), join(component, "Certs"));
    symlinkSync(join(outside, "Real.lean"), join(component, "tools", "extra.ts"));
    symlinkSync(join(outside, "missing"), join(component, "dangling"));
    const { files, problems } = listComponentFiles(component, FROZEN);
    assert.deepEqual(files.map((file) => file.path), ["goals.md", "tools/model.ts"]);
    assert.deepEqual(problems, ["symlink: Certs", "symlink: Spec.lean", "symlink: dangling", "symlink: tools/extra.ts"]);
    assertClearLines(problems, dir);
  });
});

test("a component folder that is missing, a file or a symlink is a problem", () => {
  withTempDir((dir) => {
    assert.deepEqual(listComponentFiles(join(dir, "nowhere"), FROZEN), { files: [], problems: ["the component folder does not exist"] });
    writeFileSync(join(dir, "file"), "");
    assert.deepEqual(listComponentFiles(join(dir, "file"), FROZEN), { files: [], problems: ["the component folder is not a folder (or is a symlink)"] });
    mkdirSync(join(dir, "real"));
    symlinkSync(join(dir, "real"), join(dir, "link"));
    assert.deepEqual(listComponentFiles(join(dir, "link"), FROZEN), { files: [], problems: ["the component folder is not a folder (or is a symlink)"] });
  });
});

test("a file name that is not plain text is reported on one line", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "two\nlines.txt": "", "with space.lean": "" });
    const { problems } = listComponentFiles(dir, FROZEN);
    assert.deepEqual(problems, ['unknown file: "two\\nlines.txt"', 'unknown file: "with space.lean"']);
  });
});

test("paths that differ only by case are found on any file system", () => {
  assert.deepEqual(caseTwins(["Certs/Q1_all.lean", "Certs/Q2_all.lean", "Certs/q1_all.lean", "Spec.lean"]), ["two files differ only by case: Certs/Q1_all.lean and Certs/q1_all.lean"]);
  assert.deepEqual(caseTwins(["Spec.lean", "goals.md"]), []);
});

test("two files that differ only by case are a problem where the file system allows them", (t) => {
  withTempDir((dir) => {
    writeFiles(dir, { "Certs/Q1_all.lean": "upper" });
    writeFiles(dir, { "Certs/q1_all.lean": "lower" });
    const { files, problems } = listComponentFiles(dir, FROZEN);
    if (files.length === 1) {
      t.skip("this file system folds case, so the two names are one file");
      return;
    }
    assert.deepEqual(problems, ["two files differ only by case: Certs/Q1_all.lean and Certs/q1_all.lean"]);
  });
});

test("the table of allowed paths: a path is classified the same way with or without a folder to look in", () => {
  assert.deepEqual(classifyPath("Spec.lean"), { kind: "frozen", leanModule: "Spec" });
  assert.deepEqual(classifyPath("Certs/Q1_all.lean"), { kind: "generated", leanModule: "Certs.Q1_all" });
  assert.deepEqual(classifyPath("connect/contracts/a.test.ts"), { kind: "written", leanModule: null });
  for (const path of ["spec.lean", "Spec.Lean", "Certs/Q1.lean", "Certs/_all.lean", "Certs/Q1_all.txt", "Certs/a/Q1_all.lean", "certs/Q1_all.lean", "tools/model.js", "connect/contracts/.test.ts", "../Spec.lean", "Factory.lean", "Main.lean", "toString", "constructor", ""]) {
    assert.equal(classifyPath(path), null, JSON.stringify(path));
  }
  assert.equal(mayBeFrozen("Spec.lean"), true);
  assert.equal(mayBeFrozen("wrong.json"), true);
  assert.equal(mayBeFrozen("lakefile.toml"), false);
  assert.equal(mayBeFrozen("frozen.sha256"), false);
  assert.equal(mayBeFrozen("anything.else"), false);
});
