import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importsOf } from "../../src/scan/imports-of.ts";

const FIXTURES = join(import.meta.dirname, "fixtures");

test("one import per line, in order", () => {
  assert.deepEqual(importsOf("import Bridge\nimport Proofs\n/-! doc -/\nnamespace Verdict\n"), ["Bridge", "Proofs"]);
  assert.deepEqual(importsOf(readFileSync(join(FIXTURES, "honest/bell/Verdict.lean"), "utf8")), ["Bridge", "Proofs"]);
  assert.deepEqual(importsOf(readFileSync(join(FIXTURES, "honest/bell/Spec.lean"), "utf8")), []);
});

test("the header Lean accepts: comments, two imports on a line, quoted parts, a name on the next line", () => {
  // The scout's header probe, which `lean --deps` reads as Demo.Spec, Demo.Impl, Lean.Elab.Command.
  const source = ["/- a comment before the header -/", "import «Demo».Spec  import Demo.«Impl» -- two imports on one line, quoted components", "import", "  Lean.Elab.Command", "def x := 1"].join("\n");
  assert.deepEqual(importsOf(source), ["Demo.Spec", "Demo.Impl", "Lean.Elab.Command"]);
});

test("an import inside a comment or a string is no import", () => {
  assert.deepEqual(importsOf("-- import Lean\n/- import Lake -/\nimport Spec\n"), ["Spec"]);
  assert.deepEqual(importsOf('def s := "import Lean"\n'), []);
});

test("imports after the first command are not part of the header", () => {
  assert.deepEqual(importsOf("import Spec\ndef x := 1\nimport Lean\n"), ["Spec"]);
});

test("the module system's header words are read through", () => {
  assert.deepEqual(importsOf("module\nprelude\npublic import Mod.Spec\nmeta import Init.Meta\npublic meta import A\nimport all B\n"), ["Mod.Spec", "Init.Meta", "A", "B"]);
  assert.deepEqual(importsOf(readFileSync(join(FIXTURES, "cheats/H01_module_imports_nonmodule.lean"), "utf8")), ["Demo.Impl"]);
});

test("a file with no header imports nothing", () => {
  assert.deepEqual(importsOf(""), []);
  assert.deepEqual(importsOf("namespace Spec\nend Spec\n"), []);
});
