// One writer at a time: commands that change a record do not lose each other's changes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { breakerCommand, recordCommand, resolveFindingCommand, resolveGoalCommand, statusCommand, type Context } from "../../src/readback/commands.ts";
import { LOCK_FILE, LOCK_MESSAGE, withLock } from "../../src/readback/lock.ts";
import { readReadBack } from "../../src/readback/record-file.ts";
import { makeBell, readBackAll, scratchFile, withWorkspace, withWorkspaceAsync } from "./helpers.ts";

test("the lock is held while the body runs and gone afterwards, also when the body throws", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    const inside = withLock(dir, () => {
      assert.equal(existsSync(join(dir, LOCK_FILE)), true);
      // A second taker gives up after its wait and does not run its body.
      let ran = false;
      assert.deepEqual(withLock(dir, () => void (ran = true), 60), { held: false });
      assert.equal(ran, false);
      return "done";
    });
    assert.deepEqual(inside, { held: true, value: "done" });
    assert.equal(existsSync(join(dir, LOCK_FILE)), false);
    assert.throws(() => withLock(dir, () => { throw new Error("the body failed"); }), /the body failed/);
    assert.equal(existsSync(join(dir, LOCK_FILE)), false);
  });
});

test("a command that cannot take the lock writes nothing and says what to do; status still reads", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    readBackAll(workspace, "bell", ["same", "narrower"]);
    assert.equal(breakerCommand({ dir, component: "bell", env: { FACTORY_TRANSIENT_DIR: workspace.transient } }, { findingPath: scratchFile(workspace, "f.txt", "Finding: one."), goal: null }).code, 0);
    const before = readReadBack(dir);
    // A command that was killed left its lock behind.
    writeFileSync(join(dir, LOCK_FILE), "");
    const ctx: Context = { dir, component: "bell", env: { FACTORY_TRANSIENT_DIR: workspace.transient }, lockWaitMs: 60 };
    const stopped = { code: 2, stdout: "", stderr: `read-back: ${LOCK_MESSAGE}\n` };
    assert.deepEqual(recordCommand(ctx, { goal: 1, readingPath: scratchFile(workspace, "r.txt", "A reading."), comparison: "same", by: "agent" }), stopped);
    assert.deepEqual(resolveGoalCommand(ctx, { goal: 2, choice: "keep-lean", by: "the person" }), stopped);
    assert.deepEqual(resolveFindingCommand(ctx, { id: 1, mark: "accepted", by: "the person" }), stopped);
    assert.deepEqual(breakerCommand(ctx, { findingPath: scratchFile(workspace, "g.txt", "Finding: two."), goal: null }), stopped);
    assert.deepEqual(readReadBack(dir), before);
    assert.equal(statusCommand(ctx, false).code, 1);
    assert.match(LOCK_MESSAGE, /delete \.readback\.lock in the component folder/);
  });
});

test("eight findings recorded at the same moment are all there afterwards", async () => {
  await withWorkspaceAsync(async (workspace) => {
    const dir = makeBell(workspace);
    const bin = join(import.meta.dirname, "..", "..", "bin", "read-back.ts");
    const runs = Array.from({ length: 8 }, (_, index) => {
      const file = scratchFile(workspace, `finding-${index}.txt`, `Finding: number ${index}.`);
      return new Promise<{ code: number | null; stdout: string }>((done) => {
        const child = spawn(process.execPath, [bin, "breaker", "bell", "--finding", file, "--components-dir", workspace.components], {
          env: { PATH: "/usr/bin:/bin", FACTORY_TRANSIENT_DIR: workspace.transient },
          stdio: ["ignore", "pipe", "ignore"],
        });
        let stdout = "";
        child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
        child.on("close", (code) => done({ code, stdout }));
      });
    });
    const outcomes = await Promise.all(runs);
    assert.deepEqual(outcomes.map((outcome) => outcome.code), Array.from({ length: 8 }, () => 0));
    // Each run was told a different number, and the record holds all eight texts.
    const numbers = outcomes.map((outcome) => /^ok breaker finding ([1-8]) recorded/.exec(outcome.stdout)?.[1]).sort();
    assert.deepEqual(numbers, ["1", "2", "3", "4", "5", "6", "7", "8"]);
    const record = readReadBack(dir);
    assert.equal(record.ok, true);
    if (!record.ok || record.value === null) return;
    assert.deepEqual(record.value.findings.map((finding) => finding.finding).sort(), Array.from({ length: 8 }, (_, index) => `Finding: number ${index}.`));
    assert.deepEqual(record.value.findings.map((finding) => finding.id), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith(".")), []);
  });
});

// A child process that adds one to a number in a file, slowly: it reads, waits, then writes.
// All children wait for the same starting signal, so without a lock every one of them reads the
// same number. Plain JavaScript, run with `node -e`; it imports the lock module under test.
const SLOW_ADDER = `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { withLock } from ${JSON.stringify(pathToFileURL(join(import.meta.dirname, "..", "..", "src", "readback", "lock.ts")).href)};
const [dir, counter, go, mode] = process.argv.slice(-4);
const spin = (ms) => { const until = Date.now() + ms; while (Date.now() < until) {} };
const addOne = () => {
  const seen = Number(readFileSync(counter, "utf8"));
  spin(120);
  writeFileSync(counter, String(seen + 1));
};
process.stdout.write("ready\\n");
while (!existsSync(go)) spin(2);
if (mode === "locked") { if (!withLock(dir, addOne, 30000).held) process.exitCode = 3; } else addOne();
`;

async function addConcurrently(dir: string, scratch: string, mode: "locked" | "unlocked", children: number): Promise<number> {
  const counter = join(scratch, `counter-${mode}`);
  const go = join(scratch, `go-${mode}`);
  writeFileSync(counter, "0");
  const ready: Promise<void>[] = [];
  const closed: Promise<number | null>[] = [];
  for (let i = 0; i < children; i += 1) {
    const child = spawn(process.execPath, ["--input-type=module", "-e", SLOW_ADDER, dir, counter, go, mode], { env: { PATH: "/usr/bin:/bin" }, stdio: ["ignore", "pipe", "inherit"] });
    ready.push(new Promise((done) => child.stdout.once("data", () => done())));
    closed.push(new Promise((done) => child.on("close", (code) => done(code))));
  }
  await Promise.all(ready);
  writeFileSync(go, "");
  const codes = await Promise.all(closed);
  assert.deepEqual(codes, Array.from({ length: children }, () => 0));
  return Number(readFileSync(counter, "utf8"));
}

test("across processes the lock lets one read-change-write finish before the next starts", async () => {
  await withWorkspaceAsync(async (workspace) => {
    const dir = makeBell(workspace);
    // Planted wrong version first: with no lock, every process reads 0 and the five additions leave 1.
    assert.equal(await addConcurrently(dir, workspace.scratch, "unlocked", 5), 1);
    assert.equal(await addConcurrently(dir, workspace.scratch, "locked", 5), 5);
    assert.equal(existsSync(join(dir, LOCK_FILE)), false);
  });
});
