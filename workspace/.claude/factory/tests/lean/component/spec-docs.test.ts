// Compares what the text parser says about a Spec.lean with what Lean compiled: the doc string of
// each constant, read back from the .olean with only that module loaded. On files that follow the
// grammar the two agree line for line. On a decoy they do not, which is why the compiled doc
// string, not the text, is the one a verdict may rest on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderLakefile } from "../../../src/component/lakefile.ts";
import { expectedDocs } from "../../../src/spec/expected-docs.ts";
import { parseSpec } from "../../../src/spec/parse-spec.ts";
import { compareCodeUnits } from "../../../src/util/paths.ts";
import { FIXTURES } from "../../component/helpers.ts";
import { exitStatus, hermetic, lakeBuild, output, withTree, write, type Tree } from "./hermetic.ts";

const READ_DOCS = readFileSync(join(import.meta.dirname, "ReadDocs.lean"), "utf8");
const KEYWORD_DOC = /^(?:Goal [0-9]+|Sub-goal [0-9]+|Assumption|Bound):/;

/** Builds a component that holds only this Spec.lean and returns `<constant>\t<doc string>` for every documented constant of module Spec. */
function compiledDocs(tree: Tree, name: string, spec: string): string[] {
  const dir = tree.component(name);
  write(dir, { "Spec.lean": spec, "lakefile.toml": renderLakefile(name, ["Spec"]) });
  write(tree.root, { "tools/ReadDocs.lean": READ_DOCS });
  const build = lakeBuild(tree, dir);
  assert.equal(exitStatus(build), 0, output(build));
  const read = hermetic(tree, dir, ["lake", "env", "lean", "--run", join(tree.root, "tools", "ReadDocs.lean"), "Spec"]);
  assert.equal(exitStatus(read), 0, output(read));
  return read.kind === "exited" ? read.stdout.split("\n").filter((line) => line !== "") : [];
}

/** What the text promises Lean has stored, in the reader's line format. */
function expectedLines(spec: string): string[] {
  const parsed = parseSpec(spec);
  assert.deepEqual(parsed.problems, []);
  return expectedDocs(parsed).map((entry) => `${entry.constant}\t${entry.doc}`);
}

for (const fixture of ["bell", "forms"]) {
  test(`${fixture}: the keyword lines read from the text are exactly the keyword doc strings Lean compiled`, () => {
    const spec = readFileSync(join(FIXTURES, fixture, "Spec.lean"), "utf8");
    const expected = expectedLines(spec);
    assert.equal(expected.length > 0, true);
    withTree((tree) => {
      const keywordDocs = compiledDocs(tree, fixture, spec).filter((line) => KEYWORD_DOC.test(line.split("\t")[1] ?? ""));
      assert.deepEqual(keywordDocs.sort(compareCodeUnits), expected);
    });
  });
}

test("a decoy fools the text parser and not the compiled doc strings", () => {
  // The person's sentence sits in a commented-out block; the constant Lean compiles says something else.
  const decoy = `namespace Spec
structure Handler where
  State : Type
/-
/-- Goal 1: Nothing is lost. -/
def Goal1 (h : Handler) : Prop :=
-/
/-- Something else entirely. -/
@[reducible] def Goal1 (_ : Handler) : Prop := True
end Spec
`;
  assert.deepEqual(expectedLines(decoy), ["Spec.Goal1\tGoal 1: Nothing is lost."]);
  withTree((tree) => {
    const docs = compiledDocs(tree, "decoy", decoy);
    assert.deepEqual(docs, ["Spec.Goal1\tSomething else entirely."]);
  });
});
