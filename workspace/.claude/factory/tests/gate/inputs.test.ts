import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changedInputs, inputLines, inputsDigest, readInput, textOf, type InputFile } from "../../src/gate/inputs.ts";

function withDir(body: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "factory-inputs-"));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function read(dir: string, name: string, label = name): InputFile {
  const outcome = readInput(join(dir, name), label);
  if ("problem" in outcome) throw new Error(outcome.problem);
  return outcome.file;
}

test("a file is read once, with the digest shasum would print", () => {
  withDir((dir) => {
    writeFileSync(join(dir, "Spec.lean"), "namespace Spec\nend Spec\n");
    const file = read(dir, "Spec.lean", "components/bell/Spec.lean");
    assert.equal(file.label, "components/bell/Spec.lean");
    assert.equal(file.bytes.toString("utf8"), "namespace Spec\nend Spec\n");
    assert.equal(file.sha256, createHash("sha256").update("namespace Spec\nend Spec\n").digest("hex"));
  });
});

test("planted: a symlink, a folder and a missing file are problems, never content", () => {
  withDir((dir) => {
    writeFileSync(join(dir, "real.lean"), "theorem t : True := trivial\n");
    symlinkSync(join(dir, "real.lean"), join(dir, "link.lean"));
    mkdirSync(join(dir, "folder.lean"));
    assert.deepEqual(readInput(join(dir, "link.lean"), "link.lean"), { problem: "link.lean is a symlink" });
    assert.deepEqual(readInput(join(dir, "folder.lean"), "folder.lean"), { problem: "folder.lean is not a regular file" });
    assert.deepEqual(readInput(join(dir, "absent.lean"), "absent.lean"), { problem: "absent.lean is missing" });
    assert.deepEqual(readInput(join(dir, "real.lean", "below"), "below"), { problem: "below is missing" });
  });
});

test("the input list is sorted by label, and the digest is the SHA-256 of exactly that list", () => {
  withDir((dir) => {
    writeFileSync(join(dir, "b"), "second\n");
    writeFileSync(join(dir, "a"), "first\n");
    const files = [read(dir, "b", "components/bell/Wrong.lean"), read(dir, "a", ".claude/factory/kit.sha256")];
    const list = inputLines(files);
    assert.equal(list, `${files[1]?.sha256}  .claude/factory/kit.sha256\n${files[0]?.sha256}  components/bell/Wrong.lean\n`);
    assert.equal(inputsDigest(files), createHash("sha256").update(list).digest("hex"));
    assert.equal(inputsDigest([...files].reverse()), inputsDigest(files));
    assert.match(inputsDigest([]), /^[0-9a-f]{64}$/);
  });
});

test("a file that changed, vanished or became a symlink after it was read is reported by its label", () => {
  withDir((dir) => {
    for (const name of ["same", "edited", "gone", "linked"]) writeFileSync(join(dir, name), `${name}\n`);
    const files = ["same", "edited", "gone", "linked"].map((name) => read(dir, name, `components/bell/${name}`));
    assert.deepEqual(changedInputs(files), []);
    writeFileSync(join(dir, "edited"), "edited \n");
    rmSync(join(dir, "gone"));
    rmSync(join(dir, "linked"));
    symlinkSync(join(dir, "same"), join(dir, "linked"));
    assert.deepEqual(changedInputs(files), [
      "components/bell/edited changed while the gate ran",
      "components/bell/gone is missing (it was read before the build)",
      "components/bell/linked is a symlink (it was read before the build)",
    ]);
  });
});

test("only valid UTF-8 is text", () => {
  withDir((dir) => {
    writeFileSync(join(dir, "good"), "∀ h : Handler, Goal1 h\n");
    writeFileSync(join(dir, "bad"), Buffer.from([0x61, 0xff, 0x62]));
    assert.equal(textOf(read(dir, "good")), "∀ h : Handler, Goal1 h\n");
    assert.equal(textOf(read(dir, "bad")), null);
  });
});
