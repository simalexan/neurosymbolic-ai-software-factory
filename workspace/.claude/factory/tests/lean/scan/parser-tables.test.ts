// The scan carries three facts about the toolchain as data: its token table, its attribute names
// and the module roots it ships. These tests ask the pinned Lean for each and compare, so a new
// toolchain cannot change what the lexer should read without a test going red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { compareCodeUnits } from "../../../src/util/paths.ts";
import { TOOLCHAIN_ROOTS } from "../../../src/scan/rules.ts";
import { leanLibDir, runLeanScript } from "./lean-script.ts";

const FIXTURES = join(import.meta.dirname, "..", "..", "scan", "fixtures", "lean");

test("the parser tables of the pinned Lean are the ones in the fixture", () => {
  assert.equal(runLeanScript("Dump.lean", ["Init", "Std"]), readFileSync(join(FIXTURES, "parser-tables-4.36.0.txt"), "utf8"));
});

test("the attribute names of the pinned Lean are the ones in the fixture", () => {
  assert.equal(runLeanScript("Attrs.lean", ["Init", "Std"]), readFileSync(join(FIXTURES, "attributes-4.36.0.txt"), "utf8"));
});

test("the module roots the toolchain ships are Init, Std and the ones the scan refuses to import", () => {
  const roots = readdirSync(leanLibDir())
    .filter((name) => name.endsWith(".olean"))
    .map((name) => name.slice(0, -".olean".length))
    .sort(compareCodeUnits);
  assert.deepEqual(roots, ["Init", "Std", ...TOOLCHAIN_ROOTS].sort(compareCodeUnits));
});
