import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatFinding, parseArgs } from "../../bin/scan.ts";
import { classOfComponentFile } from "../../src/scan/file-class.ts";

const KIT = join(import.meta.dirname, "..", "..");

/** Runs the bin from the kit folder, so the paths it prints are relative and the same on every machine. */
function scan(args: readonly string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ["bin/scan.ts", ...args], { cwd: KIT, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test("arguments", () => {
  assert.deepEqual(parseArgs(["a.lean"]), { fileClass: "auto", files: ["a.lean"] });
  assert.deepEqual(parseArgs(["--class", "frozen", "a.lean", "b.lean"]), { fileClass: "frozen", files: ["a.lean", "b.lean"] });
  assert.deepEqual(parseArgs(["a.lean", "--class", "generated"]), { fileClass: "generated", files: ["a.lean"] });
  assert.equal(parseArgs([]), null);
  assert.equal(parseArgs(["--class", "written"]), null);
  assert.equal(parseArgs(["--class", "trusted", "a.lean"]), null);
  assert.equal(parseArgs(["--class"]), null);
  assert.equal(parseArgs(["--fix", "a.lean"]), null);
});

test("the class of a file by its place in a component", () => {
  assert.equal(classOfComponentFile("components/bell/Spec.lean"), "frozen");
  assert.equal(classOfComponentFile("Spec.lean"), "frozen");
  assert.equal(classOfComponentFile("components/bell/Certs/Q1_all.lean"), "generated");
  assert.equal(classOfComponentFile("components\\bell\\Certs\\Q1_all.lean"), "generated");
  // The byte-identity `table` check of the gate is what shows Table.lean is generated; the scan holds it to the rules of a written file.
  assert.equal(classOfComponentFile("components/bell/Table.lean"), "written");
  assert.equal(classOfComponentFile("components/bell/Impl.lean"), "written");
  assert.equal(classOfComponentFile("components/bell/Model.lean"), "written");
  assert.equal(classOfComponentFile("components/Certs/Wrong.lean"), "generated");
  // Only the component's own Spec.lean is the goals file: a file of that name under Certs/ is held to the certificate rules.
  assert.equal(classOfComponentFile("components/bell/Certs/Spec.lean"), "generated");
});

test("one line per finding: path, line, column, rule, message", () => {
  assert.equal(formatFinding("a\\b.lean", { rule: "sorry", line: 3, column: 7, text: "sorry", message: "Remove it." }), "a/b.lean:3:7 sorry Remove it.");
});

test("a clean file: no output, exit 0", () => {
  const r = scan(["--class", "written", "tests/scan/fixtures/honest/bell/Impl.lean", "tests/scan/fixtures/honest/bell/Proofs.lean"]);
  assert.deepEqual(r, { status: 0, stdout: "", stderr: "" });
});

test("a cheat: one line per finding, exit 1, the same bytes every time", () => {
  const args = ["--class", "written", "tests/scan/fixtures/cheats/D01_skipKernelTC.lean", "tests/scan/fixtures/cheats/A02_admit.lean"];
  const r = scan(args);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "");
  const lines = r.stdout.split("\n");
  assert.equal(lines.at(-1), "");
  assert.deepEqual(
    lines.slice(0, -1).map((line) => line.split(" ").slice(0, 2).join(" ")),
    [
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:4:1 option",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:4:12 kernel-off",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:8:1 option",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:8:12 kernel-off",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:13:1 hash-command",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:14:1 hash-command",
      "tests/scan/fixtures/cheats/D01_skipKernelTC.lean:15:1 hash-command",
      "tests/scan/fixtures/cheats/A02_admit.lean:3:37 sorry",
      "tests/scan/fixtures/cheats/A02_admit.lean:5:1 hash-command",
    ],
  );
  assert.equal(scan(args).stdout, r.stdout);
});

test("without --class the class comes from the file's place", () => {
  // Spec.lean is frozen: its `namespace Spec` is fine. The same text under another name is a written file.
  assert.equal(scan(["tests/scan/fixtures/honest/bell/Spec.lean"]).status, 0);
  assert.equal(scan(["tests/scan/fixtures/honest/kit/Certs/Q1_all.lean"]).status, 0);
  assert.equal(scan(["--class", "written", "tests/scan/fixtures/honest/bell/Spec.lean"]).status, 1);
  assert.equal(scan(["--class", "written", "tests/scan/fixtures/honest/kit/Certs/Q1_all.lean"]).status, 1);
});

test("usage errors and unreadable files: exit 2", () => {
  const usage = scan([]);
  assert.equal(usage.status, 2);
  assert.equal(usage.stdout, "");
  assert.match(usage.stderr, /^usage: scan\.ts/);
  assert.equal(scan(["--class", "nonsense", "x.lean"]).status, 2);
  const missing = scan(["tests/scan/fixtures/no-such-file.lean"]);
  assert.equal(missing.status, 2);
  assert.equal(missing.stderr, "scan: cannot read tests/scan/fixtures/no-such-file.lean as UTF-8 text\n");
});

test("a file that is not UTF-8 is refused, not scanned as something else", () => {
  const dir = mkdtempSync(join(tmpdir(), "scan-bin-"));
  try {
    const path = join(dir, "Impl.lean");
    writeFileSync(path, Buffer.from([0x64, 0x65, 0x66, 0x20, 0xff, 0xfe, 0x0a]));
    const r = spawnSync(process.execPath, [join(KIT, "bin", "scan.ts"), path], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a finding and an unreadable file together: the findings are printed and the exit is 2", () => {
  const r = scan(["--class", "written", "tests/scan/fixtures/cheats/A02_admit.lean", "tests/scan/fixtures/no-such-file.lean"]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /A02_admit\.lean:3:37 sorry /);
});
