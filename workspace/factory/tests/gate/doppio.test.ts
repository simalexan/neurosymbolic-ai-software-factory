import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { after, test } from "node:test";
import { sha256OfBytes } from "../../src/frozen/hash.ts";
import { askDoppio, DOPPIO_DID_NOT_RUN, doppioRuns, readDoppio, withDoppio } from "../../src/gate/doppio.ts";
import { DOPPIO_FILE, DOPPIO_SHA256 } from "../../src/gate/pins.ts";
import { createTree, type Tree } from "../../src/gate/tree.ts";
import type { Check } from "../../src/types.ts";
import type { ToolResult } from "../../src/util/run-tool.ts";

const KIT_ROOT = resolve(import.meta.dirname, "../..");
const REAL = join(KIT_ROOT, DOPPIO_FILE);

const scratch = mkdtempSync(join(tmpdir(), "doppio-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const same = (text: string): string => text;
const exited = (status: number, stdout: string, stderr = ""): ToolResult => ({ kind: "exited", status, stdout, stderr });

function freshTree(): Tree {
  return createTree(mkdtempSync(join(scratch, "run-")), "sample");
}

/** A shell script in the program's place, with the hash that lets it be started. */
function standIn(body: string): { path: string; sha256: string } {
  const path = join(mkdtempSync(join(scratch, "stand-in-")), "doppio");
  const bytes = Buffer.from(`#!/bin/sh\n${body}\n`, "utf8");
  writeFileSync(path, bytes);
  return { path, sha256: sha256OfBytes(bytes) };
}

const exportFile = join(scratch, "export.ndjson");
writeFileSync(exportFile, "");

test("exit 0 with its line as the last one is the only yes", () => {
  assert.equal(readDoppio(exited(0, "verdict 0\n"), same), null);
  assert.equal(readDoppio(exited(0, "checking\nverdict 0\n"), same), null);
});

test("every other ending of Doppio is told apart", () => {
  const cases: readonly (readonly [ToolResult, string])[] = [
    [exited(1, "verdict 1\n"), "Doppio rejected the export (exit 1)"],
    [exited(2, "verdict 2\n"), "Doppio declined the export (exit 2: it uses something Doppio does not support), which is no rejection and no yes"],
    [exited(3, "verdict 3\n"), "Doppio made no claim (exit 3: it ran out of room), which is no rejection and no yes"],
    [exited(0, ""), 'Doppio exited 0 without the line "verdict 0"'],
    [exited(0, "verdict 0\nmore\n"), 'Doppio exited 0 without the line "verdict 0"'],
    [exited(0, "verdict 1\n"), 'Doppio exited 0 without the line "verdict 0"'],
    [exited(1, ""), 'Doppio exited 1 without the line "verdict 1"'],
    [exited(2, "verdict 0\n"), 'Doppio exited 2 without the line "verdict 2"'],
    [exited(3, ""), 'Doppio exited 3 without the line "verdict 3"'],
    [exited(4, "verdict 0\n"), "Doppio exited 4, which is none of its answers"],
    [exited(127, ""), "Doppio exited 127, which is none of its answers"],
    [{ kind: "timeout", stdout: "verdict 0\n", stderr: "" }, "Doppio did not finish in the time allowed"],
    [{ kind: "signal", signal: "SIGSEGV", stdout: "verdict 0\n", stderr: "" }, "Doppio was stopped by SIGSEGV"],
    [{ kind: "spawn-error", code: "ENOENT" }, "Doppio could not be started (ENOENT)"],
  ];
  for (const [result, words] of cases) assert.equal(readDoppio(result, same), words);
});

test("exit 125 gives Doppio's own reason from both streams, on one line, scrubbed and cut", () => {
  const scrub = (text: string): string => text.split("/secret/folder").join("<tree>");
  assert.equal(readDoppio(exited(125, "cannot open\n", "/secret/folder/export.ndjson\n"), scrub), "Doppio gave no verdict (exit 125): cannot open <tree>/export.ndjson");
  const long = readDoppio(exited(125, "x".repeat(1000)), same) ?? "";
  assert.equal([...long.slice("Doppio gave no verdict (exit 125): ".length)].length, 300);
});

test("a stand-in that says yes is believed, twice about one export file", () => {
  const yes = standIn("echo 'verdict 0'");
  assert.equal(askDoppio(yes.path, yes.sha256, freshTree(), exportFile, same), null);
  assert.equal(askDoppio(yes.path, yes.sha256, freshTree(), exportFile, same), null);
});

test("the program gets the export's absolute path and nothing else: no option, no environment, the tree as its folder", () => {
  process.env["DOPPIO_TEST_MARKER"] = "leaks";
  try {
    const tree = freshTree();
    const strict = standIn(`[ "$#" = 1 ] && [ "$1" = '${exportFile}' ] && [ "$(pwd -P)" = '${tree.root}' ] && [ -z "$HOME$DOPPIO_TEST_MARKER" ] && echo 'verdict 0'`);
    assert.equal(askDoppio(strict.path, strict.sha256, tree, relative(process.cwd(), exportFile), same), null);
    // Planted: the same script says no when the folder is another one, so its yes above meant something.
    assert.equal(askDoppio(strict.path, strict.sha256, freshTree(), exportFile, same), 'Doppio exited 1 without the line "verdict 1"');
  } finally {
    delete process.env["DOPPIO_TEST_MARKER"];
  }
});

test("planted: a silent exit 0, or a program that kills itself, is no yes", () => {
  const silent = standIn("exit 0");
  assert.equal(askDoppio(silent.path, silent.sha256, freshTree(), exportFile, same), 'Doppio exited 0 without the line "verdict 0"');
  const killed = standIn("echo 'verdict 0'\nkill -9 $$");
  assert.equal(askDoppio(killed.path, killed.sha256, freshTree(), exportFile, same), "Doppio was stopped by SIGKILL");
});

test("planted: a missing program, or one with a changed byte, is not started", () => {
  const missing = join(scratch, "not-there");
  assert.equal(askDoppio(missing, DOPPIO_SHA256, freshTree(), exportFile, same), "Doppio was not started: factory/vendor/doppio/doppio is missing");

  const started = join(scratch, "started");
  const program = standIn(`: > '${started}'\necho 'verdict 0'`);
  writeFileSync(program.path, `#!/bin/sh\n: > '${started}'\necho 'verdict 0' \n`);
  assert.equal(askDoppio(program.path, program.sha256, freshTree(), exportFile, same), "Doppio was not started: factory/vendor/doppio/doppio does not hash to the SHA-256 the gate pins");
  assert.equal(existsSync(started), false);
});

test("planted: a tree that already holds helper/doppio gives the problem text", () => {
  const yes = standIn("echo 'verdict 0'");
  const tree = freshTree();
  writeFileSync(join(tree.helper, "doppio"), "");
  assert.equal(askDoppio(yes.path, yes.sha256, tree, exportFile, same), "Doppio was not started: its copy could not be written (EEXIST)");
});

const SIX: Check = { id: "kernel-independent", ok: true, detail: "six kernels accepted" };

test("where Doppio cannot run, the line stays green and says it did not run", () => {
  for (const [platform, arch] of [["darwin", "arm64"], ["linux", "arm64"]] as const) {
    assert.equal(doppioRuns(platform, arch), false);
    const check = withDoppio(SIX, platform, arch, () => assert.fail("Doppio must not be asked"));
    assert.deepEqual(check, { ...SIX, detail: `six kernels accepted; ${DOPPIO_DID_NOT_RUN}` });
  }
});

test("on x86-64 Linux Doppio's answer decides the line", () => {
  assert.equal(doppioRuns("linux", "x64"), true);
  const yes = withDoppio(SIX, "linux", "x64", () => null);
  assert.equal(yes.ok, true);
  assert.equal(
    yes.detail,
    `six kernels accepted; Doppio accepted the same export file (exit 0), run without a sandbox on a machine that reports x86-64 Linux; the program has the SHA-256 ${DOPPIO_SHA256}, the one its authors' Lean theorem names; that theorem assumes a real x86-64 processor and a real Linux, which an emulator would imitate and this gate does not check; it follows con-leche's rules, so it is no separate opinion on them`,
  );
  const no = withDoppio(SIX, "linux", "x64", () => "Doppio rejected the export (exit 1)");
  assert.deepEqual(no, { ...SIX, ok: false, detail: "Doppio rejected the export (exit 1); before it, six kernels accepted" });
});

test("a red line of the six kernels comes back unchanged and Doppio is not asked", () => {
  const red: Check = { ...SIX, ok: false, detail: "rejected by: nanoda" };
  assert.deepEqual(withDoppio(red, "linux", "x64", () => assert.fail("Doppio must not be asked")), red);
});

test("the program in the kit has the pinned hash", () => {
  assert.equal(sha256OfBytes(readFileSync(REAL)), DOPPIO_SHA256);
});

test("the real program: yes to an empty file, no yes to a cut one or a missing one", { skip: doppioRuns(process.platform, process.arch) ? false : "Doppio needs x86-64 Linux" }, () => {
  const cut = join(scratch, "cut.ndjson");
  writeFileSync(cut, '{"meta":');
  // It accepts an empty file, which is why the gate reads the export back before it asks.
  assert.equal(askDoppio(REAL, DOPPIO_SHA256, freshTree(), exportFile, same), null);
  assert.notEqual(askDoppio(REAL, DOPPIO_SHA256, freshTree(), cut, same), null);
  assert.match(askDoppio(REAL, DOPPIO_SHA256, freshTree(), join(scratch, "no-export"), same) ?? "", /^Doppio gave no verdict \(exit 125\): /);
});
