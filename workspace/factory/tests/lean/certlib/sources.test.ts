// Checks that need no Lean: what the library folder holds, that its sources stay free of every
// escape hatch, and that the README, the fixture files and the reference writer say the same thing.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { compareCodeUnits, listFiles } from "../../../src/util/paths.ts";
import { BELL_YES, bellNo } from "./bell.ts";
import { FIXTURES_DIR, LIBRARY_DIR } from "./hermetic.ts";
import { chunkDepth, chunkedNoFile, needsChunks, noFile, yesFile } from "./shapes.ts";

/** The modules of the library in the order the root module imports them. */
const LIBRARY_MODULES = ["Statements", "Basic", "Tree", "Rows", "CheckNever", "CheckClosed", "CheckSometimes", "Histories"];

/** Words that let a proof skip the kernel, or change what compiled code does. Comments are searched too. */
const BANNED: readonly RegExp[] = [
  /\bsorry\b/,
  /\bsorryAx\b/,
  /\badmit\b/,
  /\bnative_decide\b/,
  /\+native\b/,
  /\bbv_decide\b/,
  /\baxiom\b/,
  /\bunsafe\b/,
  /\bpartial\b/,
  /\bopaque\b/,
  /\bimplemented_by\b/,
  /\bextern\b/,
  /\bcsimp\b/,
  /\binitialize\b/,
  /\bmacro\b/,
  /\bmacro_rules\b/,
  /\bsyntax\b/,
  /\bnotation\b/,
  /\belab\b/,
  /\brun_cmd\b/,
  /\bskipKernelTC\b/,
  /^\s*#/m,
  /\buniverse\b/,
];

function librarySources(): string[] {
  return listFiles(LIBRARY_DIR, "", (p) => p.endsWith(".lean"));
}

function fixture(relPath: string): string {
  return readFileSync(join(FIXTURES_DIR, relPath), "utf8");
}

test("the library folder holds the package file, the root module and one file per module", () => {
  const expected = ["Factory.lean", ...LIBRARY_MODULES.map((m) => `Factory/${m}.lean`)].sort(compareCodeUnits);
  assert.deepEqual(librarySources(), expected);
  assert.equal(
    readFileSync(join(LIBRARY_DIR, "lakefile.toml"), "utf8"),
    // The last line caps each Lean process that compiles a library module, as the component's lakefile does for its own.
    'name = "factory"\ndefaultTargets = ["Factory"]\n\n[[lean_lib]]\nname = "Factory"\nglobs = ["Factory.*"]\nweakLeanArgs = ["-M", "4096"]\n',
  );
  assert.equal(readFileSync(join(LIBRARY_DIR, "Factory.lean"), "utf8"), LIBRARY_MODULES.map((m) => `import Factory.${m}\n`).join(""));
  for (const stray of ["lean-toolchain", "lakefile.lean"]) assert.equal(existsSync(join(LIBRARY_DIR, stray)), false, `${stray} must not exist`);
});

test("no library source uses a banned construct", () => {
  for (const rel of librarySources()) {
    const text = readFileSync(join(LIBRARY_DIR, rel), "utf8");
    for (const banned of BANNED) assert.equal(banned.test(text), false, `${rel} matches ${banned}`);
    const options = text.split("\n").filter((line) => /\bset_option\b/.test(line));
    for (const line of options) assert.equal(line, "set_option autoImplicit false", `${rel}: ${line}`);
  }
});

test("the banned-construct check is not vacuous", () => {
  const planted = "theorem t : 1 = 2 := by\n  sorry\n";
  assert.equal(BANNED.some((b) => b.test(planted)), true);
  assert.equal(BANNED.some((b) => b.test("#print axioms t\n")), true);
  assert.equal(BANNED.some((b) => b.test("theorem t : 1 = 1 := by decide +kernel\n")), false);
});

test("the statements file imports nothing and stays short enough to read in one sitting", () => {
  const statements = readFileSync(join(LIBRARY_DIR, "Factory/Statements.lean"), "utf8");
  assert.equal(/^import /m.test(statements), false);
  // Five definitions state the answers; five more the behaviour rows and the tie of a check to its goal.
  assert.equal(statements.split("\n").length <= 90, true);
  const declared = [...statements.matchAll(/^(?:structure|def|theorem|abbrev|instance|inductive) (\S+)/gm)].map((m) => m[1]);
  assert.deepEqual(declared, ["Machine", "Machine.run", "Machine.Never", "Machine.Sometimes", "FalseAsWritten", "answers", "Decides", "Forbids", "AllowedUpTo", "both"]);
});

/** The fenced `lean` blocks of the README that are announced by a `<!-- file: path -->` line. */
function readmeBlocks(): Map<string, string> {
  const lines = readFileSync(join(LIBRARY_DIR, "README.md"), "utf8").split("\n");
  const blocks = new Map<string, string>();
  for (let i = 0; i < lines.length; i += 1) {
    const marker = /^<!-- file: (.+) -->$/.exec(lines[i] ?? "");
    if (marker === null) continue;
    assert.equal(lines[i + 1], "```lean", `a lean block must follow the marker on line ${i + 1}`);
    const end = lines.indexOf("```", i + 2);
    assert.notEqual(end, -1);
    blocks.set(marker[1] ?? "", `${lines.slice(i + 2, end).join("\n")}\n`);
  }
  return blocks;
}

test("every example file in the README is a fixture file, byte for byte", () => {
  const blocks = readmeBlocks();
  assert.deepEqual([...blocks.keys()].sort(), ["Certs/Q1_all.lean", "Certs/Q1_once.lean", "Certs/Q2_all.lean", "Model.lean", "Split.lean"]);
  for (const [path, text] of blocks) assert.equal(text, fixture(path), path);
});

test("the reference writer prints the fixture files, byte for byte", () => {
  assert.equal(noFile(bellNo("Q1")), fixture("Certs/Q1_all.lean"));
  assert.equal(chunkedNoFile(bellNo("Q2"), 1), fixture("Certs/Q2_all.lean"));
  assert.equal(yesFile(BELL_YES), fixture("Certs/Q1_once.lean"));
});

test("the chunk rule is the one the README states", () => {
  const readme = readFileSync(join(LIBRARY_DIR, "README.md"), "utf8");
  assert.equal(readme.includes("Use it when n × k is more than 8,000"), true);
  assert.equal(readme.includes("with n × k / 2^d at most 4,000"), true);
  assert.equal(needsChunks(1333, 6), false);
  assert.equal(needsChunks(1334, 6), true);
  assert.equal(chunkDepth(1989, 6), 2);
  assert.equal(chunkDepth(4988, 6), 3);
  assert.equal(chunkDepth(1667, 6), 2);
  assert.equal(chunkDepth(1334, 6), 2);
  assert.equal(chunkDepth(1333, 6), 1);
  assert.throws(() => chunkedNoFile(bellNo("Q2"), 0), RangeError);
});
