import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REQUIRED_FROZEN } from "../../src/component/manifest.ts";
import { FROZEN_FILE, hashFrozenFiles, isFrozenComponent, parseFrozen, readFrozen, renderFrozen, verifyFrozen } from "../../src/frozen/frozen-file.ts";
import { sha256OfBytes } from "../../src/frozen/hash.ts";
import { assertClearLines, copyFixture, withTempDir } from "../component/helpers.ts";

const SHASUM = "/usr/bin/shasum";
const A = "a".repeat(64);
const B = "b".repeat(64);
const MANIFEST = { frozen: REQUIRED_FROZEN };

/** A copy of the bell fixture, frozen the way freeze.ts will freeze it. */
function frozenBell(root: string): string {
  const dir = copyFixture("bell", root);
  const entries = hashFrozenFiles(dir, REQUIRED_FROZEN);
  assert.equal(entries.ok, true);
  if (entries.ok) writeFileSync(join(dir, FROZEN_FILE), renderFrozen(entries.value));
  return dir;
}

function problemsOf(text: string): string[] {
  const result = parseFrozen(text);
  return result.ok ? [] : result.problems;
}

test("rendering sorts by path and writes hash, two spaces, path, newline", () => {
  const text = renderFrozen([
    { path: "world.md", sha256: B },
    { path: "Spec.lean", sha256: A },
    { path: "factory.json", sha256: B },
  ]);
  assert.equal(text, `${A}  Spec.lean\n${B}  factory.json\n${B}  world.md\n`);
});

test("what rendering writes, parsing reads back; and accepted text is canonical", () => {
  const entries = [
    { path: "Spec.lean", sha256: A },
    { path: "connect/table.json", sha256: B },
    { path: "goals.md", sha256: sha256OfBytes(Buffer.from("x")) },
  ];
  const text = renderFrozen(entries);
  const parsed = parseFrozen(text);
  assert.deepEqual(parsed, { ok: true, value: entries });
  if (parsed.ok) assert.equal(renderFrozen(parsed.value), text);
});

test("rendering refuses what parsing would refuse", () => {
  assert.throws(() => renderFrozen([]), TypeError);
  assert.throws(() => renderFrozen([{ path: "Spec.lean", sha256: "A".repeat(64) }]), TypeError);
  assert.throws(() => renderFrozen([{ path: "Spec.lean", sha256: "abc" }]), TypeError);
  assert.throws(() => renderFrozen([{ path: "../Spec.lean", sha256: A }]), TypeError);
  assert.throws(() => renderFrozen([{ path: "Spec.lean", sha256: A }, { path: "Spec.lean", sha256: B }]), /listed twice/);
});

test("an empty file is a problem", () => {
  assert.deepEqual(problemsOf(""), ["frozen.sha256 is empty"]);
  assert.deepEqual(problemsOf("\n"), ["frozen.sha256 line 1 is empty"]);
});

test("carriage returns are a problem", () => {
  assert.deepEqual(problemsOf(`${A}  Spec.lean\r\n`), ["frozen.sha256 has carriage returns (line ends must be LF)"]);
});

test("uppercase hex is a problem", () => {
  assert.deepEqual(problemsOf(`${"A".repeat(64)}  Spec.lean\n`), ["frozen.sha256 line 1: the hash has uppercase letters"]);
});

test("a malformed line is a problem: shasum would skip it without a word", () => {
  const malformed = [`${"a".repeat(63)}  Spec.lean`, `${"a".repeat(65)}  Spec.lean`, `${A} Spec.lean`, `${A}\tSpec.lean`, `${A} *Spec.lean`, `${A}  `, A, "Spec.lean", `${"g".repeat(64)}  Spec.lean`, `SHA256 (Spec.lean) = ${A}`, ` ${A}  Spec.lean`];
  for (const line of malformed) {
    assert.deepEqual(problemsOf(`${line}\n`), ["frozen.sha256 line 1 is not <64 lowercase hex digits><2 spaces><path>"], JSON.stringify(line));
  }
  assert.deepEqual(problemsOf(`${A}  Spec.lean\n\n${B}  goals.md\n`), ["frozen.sha256 line 2 is empty"]);
});

test("an unsafe path is a problem", () => {
  for (const path of ["../Spec.lean", "/etc/passwd", "a//b", "./Spec.lean", ".hidden", " Spec.lean", "Spec.lean ", "-x", "a\\b", "a b", "~/x", "Spec.lean\tx", "a/../b"]) {
    assert.deepEqual(problemsOf(`${A}  ${path}\n`), [`frozen.sha256 line 1: unsafe path ${JSON.stringify(path)}`], JSON.stringify(path));
  }
});

test("a path listed twice is a problem, also with the same hash", () => {
  assert.deepEqual(problemsOf(`${A}  Spec.lean\n${B}  Spec.lean\n`), ["frozen.sha256 line 2: Spec.lean is listed twice"]);
  assert.deepEqual(problemsOf(`${A}  Spec.lean\n${A}  Spec.lean\n`), ["frozen.sha256 line 2: Spec.lean is listed twice"]);
});

test("paths out of order and a missing final newline are problems", () => {
  assert.deepEqual(problemsOf(`${A}  goals.md\n${B}  Spec.lean\n`), ["frozen.sha256: the paths are not in sorted order"]);
  assert.deepEqual(problemsOf(`${A}  Spec.lean`), ["frozen.sha256 does not end with a newline"]);
});

test("every problem of a file is reported, one clear line each", () => {
  const problems = problemsOf(`${A} Spec.lean\n${"B".repeat(64)}  goals.md\n${A}  ../x\n`);
  assert.equal(problems.length, 3);
  assertClearLines(problems);
});

test("shasum accepts the rendered file", (t) => {
  if (!existsSync(SHASUM)) {
    t.skip("no /usr/bin/shasum on this machine");
    return;
  }
  withTempDir((root) => {
    const dir = frozenBell(root);
    const check = spawnSync(SHASUM, ["-a", "256", "-c", FROZEN_FILE], { cwd: dir, encoding: "utf8" });
    assert.equal(check.status, 0);
    assert.equal(check.stdout, "Spec.lean: OK\nfactory.json: OK\ngoals.md: OK\nworld.md: OK\n");
    // The reason the gate does not use shasum: it passes a file whose second line it cannot read.
    appendFileSync(join(dir, FROZEN_FILE), `${"a".repeat(63)}  Bridge.lean\n`);
    assert.equal(spawnSync(SHASUM, ["-a", "256", "-c", FROZEN_FILE], { cwd: dir, encoding: "utf8" }).status, 0);
    assert.equal(readFrozen(dir).ok, false);
  });
});

test("a frozen component verifies", () => {
  withTempDir((root) => {
    const dir = frozenBell(root);
    assert.deepEqual(verifyFrozen(dir, MANIFEST), { ok: true, detail: "4 frozen files match frozen.sha256", problems: [] });
    assert.equal(isFrozenComponent(dir), true);
  });
});

test("one changed byte in a frozen file is caught", () => {
  withTempDir((root) => {
    for (const path of REQUIRED_FROZEN) {
      const dir = frozenBell(join(root, path));
      appendFileSync(join(dir, path), " ");
      assert.deepEqual(verifyFrozen(dir, MANIFEST), { ok: false, detail: `${path} has changed since it was frozen`, problems: [`${path} has changed since it was frozen`] });
    }
  });
});

test("a frozen file that is missing, a symlink or a folder is caught", () => {
  withTempDir((root) => {
    const dir = frozenBell(root);
    renameSync(join(dir, "goals.md"), join(root, "goals.md"));
    assert.deepEqual(verifyFrozen(dir, MANIFEST).problems, ["goals.md is missing"]);
    // Same bytes behind a link: still refused, the link could point anywhere tomorrow.
    symlinkSync(join(root, "goals.md"), join(dir, "goals.md"));
    assert.deepEqual(verifyFrozen(dir, MANIFEST).problems, ["goals.md cannot be hashed (it is not a regular file, or cannot be read)"]);
    rmSync(join(dir, "goals.md"));
    mkdirSync(join(dir, "goals.md"));
    assert.deepEqual(verifyFrozen(dir, MANIFEST).problems, ["goals.md cannot be hashed (it is not a regular file, or cannot be read)"]);
  });
});

test("the record must list exactly the manifest's frozen paths", () => {
  withTempDir((root) => {
    const dir = frozenBell(root);
    const more = verifyFrozen(dir, { frozen: [...REQUIRED_FROZEN, "model.json"] });
    assert.deepEqual(more.problems, ['frozen.sha256 does not list "model.json", which factory.json freezes']);
    const fewer = verifyFrozen(dir, { frozen: REQUIRED_FROZEN.filter((path) => path !== "world.md") });
    assert.deepEqual(fewer.problems, ["frozen.sha256 lists world.md, which factory.json does not freeze"]);
    assert.equal(fewer.ok, false);
  });
});

test("a record that lists a subset passes shasum and fails here", () => {
  withTempDir((root) => {
    const dir = frozenBell(root);
    const entries = hashFrozenFiles(dir, ["factory.json", "goals.md", "world.md"]);
    if (entries.ok) writeFileSync(join(dir, FROZEN_FILE), renderFrozen(entries.value));
    appendFileSync(join(dir, "Spec.lean"), "\n-- changed after approval\n");
    const result = verifyFrozen(dir, MANIFEST);
    assert.equal(result.ok, false);
    assert.deepEqual(result.problems, ['frozen.sha256 does not list "Spec.lean", which factory.json freezes']);
  });
});

test("a missing, damaged or linked record is a problem, and the component still counts as frozen", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    assert.equal(isFrozenComponent(dir), false);
    assert.deepEqual(verifyFrozen(dir, MANIFEST), { ok: false, detail: "frozen.sha256 is missing: the component is not frozen", problems: ["frozen.sha256 is missing: the component is not frozen"] });

    writeFileSync(join(dir, FROZEN_FILE), "garbage\n");
    assert.equal(isFrozenComponent(dir), true);
    assert.equal(verifyFrozen(dir, MANIFEST).ok, false);

    rmSync(join(dir, FROZEN_FILE));
    writeFileSync(join(root, "elsewhere.sha256"), "");
    symlinkSync(join(root, "elsewhere.sha256"), join(dir, FROZEN_FILE));
    assert.equal(isFrozenComponent(dir), true);
    assert.deepEqual(verifyFrozen(dir, MANIFEST).problems, ["frozen.sha256 is a symlink"]);
  });
});

test("a frozen file behind a linked folder is refused", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    mkdirSync(join(root, "outside"));
    writeFileSync(join(root, "outside", "table.json"), "{}");
    symlinkSync(join(root, "outside"), join(dir, "connect"));
    assert.deepEqual(hashFrozenFiles(dir, ["connect/table.json"]), { ok: false, problems: ["connect/table.json is not inside a real folder"] });
  });
});

test("hashing for a freeze reports every file it cannot hash and never a partial list", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    const result = hashFrozenFiles(dir, [...REQUIRED_FROZEN, "model.json", "../outside", "goals.md"]);
    assert.deepEqual(result, { ok: false, problems: ['"../outside" is not a plain relative path', "model.json is missing"] });
    const good = hashFrozenFiles(dir, ["world.md", "goals.md", "goals.md"]);
    assert.equal(good.ok, true);
    if (good.ok) assert.deepEqual(good.value.map((entry) => entry.path), ["goals.md", "world.md"]);
  });
});
