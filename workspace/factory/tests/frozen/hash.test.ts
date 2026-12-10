import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sha256OfBytes, sha256OfFile } from "../../src/frozen/hash.ts";
import { withTempDir } from "../component/helpers.ts";

const SHASUM = "/usr/bin/shasum";

test("the digest is the standard SHA-256, in lowercase hex", () => {
  assert.equal(sha256OfBytes(Buffer.from("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256OfBytes(new Uint8Array()), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

test("a file is hashed as raw bytes: line ends and invalid UTF-8 count", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "lf"), "a\nb\n");
    writeFileSync(join(dir, "crlf"), "a\r\nb\r\n");
    writeFileSync(join(dir, "bytes"), Buffer.from([0xff, 0xfe, 0x00]));
    assert.equal(sha256OfFile(join(dir, "lf")), sha256OfBytes(Buffer.from("a\nb\n")));
    assert.notEqual(sha256OfFile(join(dir, "lf")), sha256OfFile(join(dir, "crlf")));
    assert.equal(sha256OfFile(join(dir, "bytes")), sha256OfBytes(Buffer.from([0xff, 0xfe, 0x00])));
  });
});

test("it agrees with shasum on the same file", (t) => {
  if (!existsSync(SHASUM)) {
    t.skip("no /usr/bin/shasum on this machine");
    return;
  }
  withTempDir((dir) => {
    writeFileSync(join(dir, "Spec.lean"), "def x := 1\n");
    const shasum = spawnSync(SHASUM, ["-a", "256", "Spec.lean"], { cwd: dir, encoding: "utf8" });
    assert.equal(shasum.stdout, `${sha256OfFile(join(dir, "Spec.lean"))}  Spec.lean\n`);
  });
});

test("a symlink, a folder and a missing path are refused, not hashed", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "real"), "x");
    symlinkSync(join(dir, "real"), join(dir, "link"));
    mkdirSync(join(dir, "folder"));
    assert.throws(() => sha256OfFile(join(dir, "link")), /symlink/);
    assert.throws(() => sha256OfFile(join(dir, "folder")), /not a regular file/);
    assert.throws(() => sha256OfFile(join(dir, "missing")), /ENOENT/);
  });
});
