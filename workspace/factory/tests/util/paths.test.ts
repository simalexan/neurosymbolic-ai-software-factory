import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compareCodeUnits, listFiles } from "../../src/util/paths.ts";

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "paths-"));
  mkdirSync(join(root, "Goals", "sub"), { recursive: true });
  mkdirSync(join(root, "Goals", ".lake"), { recursive: true });
  mkdirSync(join(root, "Goals", "node_modules"), { recursive: true });
  // Created out of order on purpose.
  for (const f of ["zeta.lean", "Alpha.lean", "sub/inner.lean", "sub.lean", "sub-x.lean", "a b.lean", "B.lean", "10.lean", "9.lean", ".hidden.lean", ".lake/junk.lean", "node_modules/dep.lean", "notes.txt"]) {
    writeFileSync(join(root, "Goals", f), "");
  }
  return root;
}

test("listFiles: sorted by code unit over the whole relative path, dot-entries and node_modules skipped", () => {
  const root = fixture();
  try {
    assert.deepEqual(listFiles(root, "Goals", (p) => p.endsWith(".lean")), [
      "Goals/10.lean",
      "Goals/9.lean",
      "Goals/Alpha.lean",
      "Goals/B.lean",
      "Goals/a b.lean",
      "Goals/sub-x.lean",
      "Goals/sub.lean",
      "Goals/sub/inner.lean",
      "Goals/zeta.lean",
    ]);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test("listFiles order equals `LC_ALL=C sort` for ASCII names", () => {
  const root = fixture();
  try {
    const ours = listFiles(root, "Goals");
    const sorted = spawnSync("/usr/bin/sort", [], { input: [...ours].reverse().join("\n") + "\n", encoding: "utf8", env: { LC_ALL: "C" } });
    assert.equal(sorted.status, 0);
    assert.equal(sorted.stdout, ours.join("\n") + "\n");
  } finally {
    rmSync(root, { recursive: true });
  }
});

test("compareCodeUnits is not localeCompare", () => {
  const xs = ["a", "B", "_", "10", "9"];
  assert.deepEqual([...xs].sort(compareCodeUnits), ["10", "9", "B", "_", "a"]);
  assert.notDeepEqual([...xs].sort((a, b) => a.localeCompare(b)), [...xs].sort(compareCodeUnits));
});
