import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { freeze, run } from "../../bin/kit-freeze.ts";
import { checkKit, currentKitRecord, EXPORTER_FILE, isKitSource, KIT_RECORD, listKitFiles, parseKitRecord, readKit, renderKitRecord } from "../../src/gate/kit-files.ts";

const REAL_KIT = join(import.meta.dirname, "..", "..");

const FILES: Readonly<Record<string, string>> = {
  "lean/lakefile.toml": 'name = "factory"\n',
  "lean/Factory.lean": "import Factory.Statements\n",
  "lean/Factory/Statements.lean": "namespace Factory\nend Factory\n",
  "audit/lakefile.toml": 'name = "auditor"\n',
  "audit/Main.lean": "def main : IO Unit := pure ()\n",
  "src/gate/lean/OwnExport.lean": "def main : IO Unit := pure ()\n",
  "lean/README.md": "not a source file\n",
};

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A small stand-in kit, frozen. */
function withKit(body: (kit: string) => void): void {
  const kit = mkdtempSync(join(tmpdir(), "factory-kit-"));
  try {
    for (const [path, text] of Object.entries(FILES)) write(kit, path, text);
    assert.equal(freeze(kit, false).code, 0);
    body(kit);
  } finally {
    rmSync(kit, { recursive: true, force: true });
  }
}

test("the kit's sources are the Lean files and lakefiles of lean/, audit/ and the gate's helper folder", () => {
  withKit((kit) => {
    assert.deepEqual(listKitFiles(kit), ["audit/Main.lean", "audit/lakefile.toml", "lean/Factory.lean", "lean/Factory/Statements.lean", "lean/lakefile.toml", "src/gate/lean/OwnExport.lean"]);
    assert.equal(isKitSource("lean/README.md"), false);
    assert.equal(isKitSource("lean/lakefile.lean"), true);
    assert.equal(isKitSource("audit/lake-manifest.json"), false);
  });
});

test("a frozen kit passes, and what was read is what the record lists", () => {
  withKit((kit) => {
    const read = readKit(kit);
    assert.deepEqual(checkKit(read), { ok: true, detail: "6 kit files match kit.sha256", problems: [] });
    assert.deepEqual(read.files.map((file) => file.label), listKitFiles(kit).map((path) => `.claude/factory/${path}`));
    assert.equal(read.record?.label, ".claude/factory/kit.sha256");
    const record = readFileSync(join(kit, KIT_RECORD), "utf8");
    assert.match(record, /^[0-9a-f]{64} {2}audit\/Main\.lean\n/);
    const parsed = parseKitRecord(record);
    assert.equal("entries" in parsed ? renderKitRecord(parsed.entries) : "", record);
  });
});

test("planted: one changed byte in a kit source fails the check and names the file", () => {
  withKit((kit) => {
    write(kit, "lean/Factory/Statements.lean", "namespace Factory\n\nend Factory\n");
    const check = checkKit(readKit(kit));
    assert.equal(check.ok, false);
    assert.equal(check.detail, "lean/Factory/Statements.lean has changed since the kit was frozen");
  });
});

test("planted: an extra source file, a removed one and a lakefile.lean each fail the check", () => {
  withKit((kit) => {
    write(kit, "lean/Factory/Extra.lean", "theorem Factory.extra : True := trivial\n");
    assert.deepEqual(checkKit(readKit(kit)).problems, ["lean/Factory/Extra.lean is not listed in kit.sha256"]);
  });
  withKit((kit) => {
    rmSync(join(kit, "audit/Main.lean"));
    assert.deepEqual(checkKit(readKit(kit)).problems, ["audit/Main.lean is listed in kit.sha256 and is not there (or is not a kit source file)"]);
  });
  withKit((kit) => {
    write(kit, "audit/lakefile.lean", "import Lake\n");
    assert.deepEqual(checkKit(readKit(kit)).problems, ["audit/lakefile.lean is not listed in kit.sha256"]);
  });
});

test("planted: a kit source replaced by a symlink to the same bytes is not the frozen file", () => {
  withKit((kit) => {
    write(kit, "elsewhere.lean", FILES["audit/Main.lean"] ?? "");
    rmSync(join(kit, "audit/Main.lean"));
    symlinkSync(join(kit, "elsewhere.lean"), join(kit, "audit/Main.lean"));
    assert.equal(checkKit(readKit(kit)).ok, false);
  });
});

test("a missing, empty or malformed record fails the check", () => {
  withKit((kit) => {
    rmSync(join(kit, KIT_RECORD));
    assert.deepEqual(checkKit(readKit(kit)).problems, [".claude/factory/kit.sha256 is missing"]);
  });
  const digest = "a".repeat(64);
  assert.deepEqual(parseKitRecord(""), { problems: ["kit.sha256 is empty"] });
  assert.deepEqual(parseKitRecord(`${digest}  lean/Factory.lean`), { problems: ["kit.sha256 does not end with a newline"] });
  assert.deepEqual(parseKitRecord(`${digest} lean/Factory.lean\n`), { problems: ["kit.sha256 line 1 is not <64 lowercase hex digits><2 spaces><path>"] });
  assert.deepEqual(parseKitRecord(`${digest.toUpperCase()}  lean/Factory.lean\n`), { problems: ["kit.sha256 line 1 is not <64 lowercase hex digits><2 spaces><path>"] });
  assert.deepEqual(parseKitRecord(`${digest}  lean/../../etc/passwd\n`), { problems: ["kit.sha256 line 1 is not <64 lowercase hex digits><2 spaces><path>"] });
  assert.deepEqual(parseKitRecord(`${digest}  lean/b.lean\n${digest}  lean/a.lean\n`), { problems: ["kit.sha256 line 2: the paths are not sorted, or one is listed twice"] });
  assert.deepEqual(parseKitRecord(`${digest}  lean/a.lean\n${digest}  lean/a.lean\n`), { problems: ["kit.sha256 line 2: the paths are not sorted, or one is listed twice"] });
});

test("kit-freeze writes the record, says when it is current, and with --check writes nothing", () => {
  withKit((kit) => {
    assert.deepEqual(freeze(kit, true), { code: 0, stdout: "ok kit kit.sha256 is current: 6 files\n", stderr: "" });
    write(kit, "audit/Main.lean", "def main : IO Unit := pure ()\n-- changed\n");
    const before = readFileSync(join(kit, KIT_RECORD), "utf8");
    assert.equal(freeze(kit, true).code, 1);
    assert.equal(readFileSync(join(kit, KIT_RECORD), "utf8"), before);
    assert.deepEqual(freeze(kit, false), { code: 0, stdout: "ok kit wrote kit.sha256: 6 files\n", stderr: "" });
    assert.notEqual(readFileSync(join(kit, KIT_RECORD), "utf8"), before);
    assert.equal(checkKit(readKit(kit)).ok, true);
  });
  assert.equal(run(["--write"]).code, 2);
  assert.equal(run(["--check", "--check"]).code, 2);
});

test("the workspace's kit.sha256 is current: it lists every kit source file with its hash", () => {
  const current = currentKitRecord(REAL_KIT);
  assert.equal("text" in current, true);
  if (!("text" in current)) return;
  assert.equal(readFileSync(join(REAL_KIT, KIT_RECORD), "utf8"), current.text, "run: node .claude/factory/bin/kit-freeze.ts");
  assert.equal(checkKit(readKit(REAL_KIT)).ok, true);
  assert.equal(listKitFiles(REAL_KIT).includes(EXPORTER_FILE), true);
});
