// The reader's bundle and the Spec.lean it was made from compile to the same constants.
//
// CLAIM. For each source below, Lean 4.36.0 compiles the bundle text (`bundleSpecOf`, every
// comment replaced by spaces) and the original text to modules that declare the same constants:
// same names, same kinds, same types, same values, printed by one probe that loads the compiled
// module as data. So what the reader reads is, to Lean's kernel, what the person's goals are.
//
// What that rests on: the kit's lexer agreeing with Lean about what a comment is. The fast tests
// compare the lexer with Lean's parser token by token; this test asks Lean about the result.
// What it does not show: anything about doc strings (they are what the bundle removes), or about
// a source outside these three.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { bundleSpecOf } from "../../../src/readback/bundle.ts";
import { runTool, type ToolResult } from "../../../src/util/run-tool.ts";
import { SPEC_LEAN } from "../../readback/helpers.ts";

const TOOLCHAIN = "leanprover/lean4:v4.36.0";
const ELAN_HOME = process.env["ELAN_HOME"] ?? join(homedir(), ".elan");
const PROBE = join(import.meta.dirname, "DumpConstants.lean");
const GATE_FIXTURE_SPEC = join(import.meta.dirname, "..", "gate", "fixtures", "bell", "Spec.lean");

/** Comment-like text inside strings and chars, nested comments, comments in odd places. */
const ADVERSARIAL = [
  '/-! module doc with a "quote and -- dashes -/',
  "set_option autoImplicit false",
  "namespace Spec",
  '/- outer /- inner -/ still outer " -/',
  'def dashes : String := "-- not a comment /- nor this -/" -- but this is',
  "def quote : Char := '\"' -- a comment after a char that looks like a string start",
  'def slash : String := "/-"',
  "/-- doc -/ def n : Nat := 1 /- trailing block -/ + /- mid -/ 2",
  "structure Handler where",
  "  /-- field doc -/",
  "  State : Type -- the memory",
  "  init : State",
  "def Goal1 (h : Handler) : Prop := -- end of line",
  "  /- leading -/ h.init = h.init",
  "theorem t : n = 3 := by",
  "  -- a comment inside a tactic block",
  "  decide",
  "end Spec",
  "",
].join("\n");

let root: string;
let count = 0;

before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "factory-readback-lean-")));
  mkdirSync(join(root, "home"));
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

/** One toolchain program, nothing inherited, memory capped. Lake is not involved: one file, one `lean`. */
function lean(cwd: string, args: readonly string[], leanPath: string): ToolResult {
  return runTool(join(ELAN_HOME, "bin", "elan"), ["run", TOOLCHAIN, "lean", "-M", "4096", ...args], {
    cwd,
    timeoutMs: 600_000,
    env: { HOME: join(root, "home"), ELAN_HOME, PATH: [join(ELAN_HOME, "bin"), "/usr/bin", "/bin"].join(":"), LEAN_PATH: leanPath, LC_ALL: "C", TZ: "UTC" },
  });
}

function said(result: ToolResult): string {
  return result.kind === "spawn-error" ? result.code : `${result.kind === "exited" ? `exit ${result.status}` : result.kind}\n${result.stdout}\n${result.stderr}`;
}

/** Compiles `source` as module Spec in a folder of its own and returns the probe's lines, or null when Lean refuses the source. */
function constantsOf(source: string): string[] | null {
  count += 1;
  const dir = join(root, `case-${count}`);
  mkdirSync(dir);
  writeFileSync(join(dir, "Spec.lean"), source);
  cpSync(PROBE, join(dir, "DumpConstants.lean"));
  const compiled = lean(dir, ["-o", "Spec.olean", "Spec.lean"], dir);
  if (compiled.kind !== "exited" || compiled.status !== 0) return null;
  const dumped = lean(dir, ["--run", "DumpConstants.lean"], dir);
  assert.equal(dumped.kind === "exited" ? dumped.status : dumped.kind, 0, said(dumped));
  return dumped.kind === "exited" ? dumped.stdout.split("\n").filter((line) => line !== "") : [];
}

const SOURCES: readonly (readonly [string, string])[] = [
  ["the read-back tests' own Spec.lean", SPEC_LEAN],
  ["the gate fixture's Spec.lean, with sub-goals and a bridge", readFileSync(GATE_FIXTURE_SPEC, "utf8")],
  ["a Spec.lean built to trip a comment remover", ADVERSARIAL],
];

for (const [what, source] of SOURCES) {
  test(`${what}: the bundle compiles to the same constants as the original`, () => {
    const bundle = bundleSpecOf(source);
    // The bundle is another text: the comments are gone, and nothing else moved.
    assert.notEqual(bundle, source);
    assert.equal(bundle.split("\n").length, source.split("\n").length);
    assert.equal(bundle.includes("/-") && !source.includes('"/-"'), false);
    const original = constantsOf(source);
    const stripped = constantsOf(bundle);
    assert.notEqual(original, null, "Lean refused the original");
    assert.notEqual(stripped, null, "Lean refused the bundle");
    assert.equal((original ?? []).length > 10, true);
    assert.deepEqual(stripped, original);
  });
}

test("planted: a bundle that differs in one character of code does not compile to the same constants", () => {
  const original = constantsOf(SPEC_LEAN);
  assert.notEqual(original, null);
  const bundle = bundleSpecOf(SPEC_LEAN);
  // The goal weakened from "at most once" to "at most twice": what a faulty or dishonest bundle could show a reader.
  assert.equal(bundle.includes("w.calls ≤ 1"), true);
  const weaker = constantsOf(bundle.replace("w.calls ≤ 1", "w.calls ≤ 2"));
  assert.notEqual(weaker, null);
  assert.notDeepEqual(weaker, original);
  const changed = (weaker ?? []).filter((line, index) => line !== (original ?? [])[index]);
  assert.equal(changed.length, 1);
  assert.match(changed[0] ?? "", /^def Spec\.Goal1 : /);
});

test("planted: a remover that deletes a comment instead of blanking it glues two names into a third, and the constants differ", () => {
  // `a/- … -/b` is `a` applied to `b`. With the comment deleted it reads `ab`, which is another constant.
  const source = ["namespace Spec", "def ab : Nat := 7", "def a (x : Nat) : Nat := x", "def b : Nat := 1", "def r : Nat := a/- the argument -/b", "end Spec", ""].join("\n");
  const original = constantsOf(source);
  assert.notEqual(original, null);
  assert.deepEqual(constantsOf(bundleSpecOf(source)), original);
  assert.equal(bundleSpecOf(source).includes("def r : Nat := a                  b"), true);

  const deleted = constantsOf(source.replace("/- the argument -/", ""));
  assert.notEqual(deleted, null);
  assert.notDeepEqual(deleted, original);
  assert.equal((original ?? []).includes("def Spec.r : Nat := Spec.a Spec.b"), true);
  assert.equal((deleted ?? []).includes("def Spec.r : Nat := Spec.ab"), true);
});
