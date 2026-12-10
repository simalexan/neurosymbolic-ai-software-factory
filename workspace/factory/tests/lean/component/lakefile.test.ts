// Runs Lake for real on the generated lakefile. Each claim made in src/component/lakefile.ts about
// what the text makes Lake do is one test here, including the cases where it does less than one
// might hope.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listComponentFiles } from "../../../src/component/files.ts";
import { renderLakefile } from "../../../src/component/lakefile.ts";
import { compiledModules, exitStatus, lakeBuild, output, withTree, write } from "./hermetic.ts";

const SPEC = "import Factory\nnamespace Spec\ndef Goal1 (n : Nat) : Prop := n = Factory.two\nend Spec\n";
const IMPL = "import Spec\ntheorem Impl.ok : Spec.Goal1 2 := rfl\n";
const CERTIFICATE = "import Spec\nnamespace Certs.Q1_all\ntheorem answer_no : Spec.Goal1 2 := rfl\nend Certs.Q1_all\n";
/** Would fail the build if Lake compiled it. */
const FALSE_THEOREM = "theorem Stray.bad : 1 = 2 := rfl\n";

test("lake build Component compiles exactly the listed modules; a .lean file that is not listed is not compiled", () => {
  withTree((tree) => {
    const dir = tree.component("demo-1");
    const modules = ["Spec", "Impl", "Certs.Q1_all"];
    write(dir, { "Spec.lean": SPEC, "Impl.lean": IMPL, "Certs/Q1_all.lean": CERTIFICATE, "Stray.lean": FALSE_THEOREM, "lakefile.toml": renderLakefile("demo-1", modules) });

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), ["Certs.Q1_all", "Impl", "Spec"]);
    assert.deepEqual(compiledModules(tree.kit), ["Factory", "Factory.Basic"]);
    assert.equal(output(build).includes("Stray"), false);

    // The planted wrong input: list the stray file and the same tree no longer builds. So the
    // list, and nothing else, decided what was compiled above.
    write(dir, { "lakefile.toml": renderLakefile("demo-1", [...modules, "Stray"]) });
    const withStray = lakeBuild(tree, dir);
    assert.equal(exitStatus(withStray), 1, output(withStray));
    assert.match(output(withStray), /error: Stray\.lean:1:/);
  });
});

test("a listed module with an error fails the build", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    write(dir, { "Spec.lean": SPEC, "Impl.lean": "import Spec\ntheorem Impl.ok : Spec.Goal1 3 := rfl\n", "lakefile.toml": renderLakefile("demo", ["Spec", "Impl"]) });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 1, output(build));
    assert.match(output(build), /error: Impl\.lean:2:/);
    assert.deepEqual(compiledModules(dir), ["Spec"]);
  });
});

test("a listed module that imports a file which is not listed fails to build", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    write(dir, { "Spec.lean": "import Helper\ndef Spec.x : Nat := Helper.y\n", "Helper.lean": "def Helper.y : Nat := 1\n", "lakefile.toml": renderLakefile("demo", ["Spec"]) });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 1, output(build));
    assert.match(output(build), /unknown module prefix 'Helper'/);
    assert.deepEqual(compiledModules(dir), []);
  });
});

test("the exception: a file in a folder named after a listed module is compiled when imported, and the closed world refuses that folder", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    write(dir, { "Spec.lean": "import Spec.Extra\ndef Spec.x : Nat := Spec.Extra.y\n", "Spec/Extra.lean": "def Spec.Extra.y : Nat := 1\n", "lakefile.toml": renderLakefile("demo", ["Spec"]) });
    // What keeps this out of a gate build: the listing never returns Spec/Extra.lean, so it is never copied.
    const listed = listComponentFiles(dir, { frozen: [] });
    assert.deepEqual(listed.files.map((file) => file.path), ["Spec.lean", "lakefile.toml"]);
    assert.deepEqual(listed.problems, ["unknown folder: Spec/"]);

    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), ["Spec", "Spec.Extra"]);
  });
});

test("a build in the component folder leaves a lake-manifest.json behind, and the listing passes over it as it does over .lake", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    write(dir, { "Spec.lean": SPEC, "lakefile.toml": renderLakefile("demo", ["Spec"]) });
    assert.deepEqual(listComponentFiles(dir, { frozen: [] }).problems, []);
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    // Both are there, and neither is listed: a gate copies only listed files, so it sees neither.
    assert.equal(existsSync(join(dir, "lake-manifest.json")) && existsSync(join(dir, ".lake")), true);
    const listed = listComponentFiles(dir, { frozen: [] });
    assert.deepEqual(listed.problems, []);
    assert.deepEqual(listed.files.map((file) => file.path), ["Spec.lean", "lakefile.toml"]);
  });
});

test('a component called "factory" still gets the kit, because its package is not named "factory"', () => {
  withTree((tree) => {
    const dir = tree.component("factory");
    const lakefile = renderLakefile("factory", ["Spec"]);
    write(dir, { "Spec.lean": SPEC, "lakefile.toml": lakefile });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), ["Spec"]);
  });
  withTree((tree) => {
    // The planted wrong text: name the package after the component alone and Lake drops the dependency.
    const dir = tree.component("factory");
    const naive = renderLakefile("factory", ["Spec"]).replace('name = "component-factory"', 'name = "factory"');
    write(dir, { "Spec.lean": SPEC, "lakefile.toml": naive });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 1, output(build));
    assert.match(output(build), /unknown module prefix 'Factory'/);
  });
});

test("an empty module list builds nothing and exits 0: a green build of no modules is not a pass", () => {
  withTree((tree) => {
    const dir = tree.component("demo");
    write(dir, { "Spec.lean": FALSE_THEOREM, "lakefile.toml": renderLakefile("demo", []) });
    const build = lakeBuild(tree, dir);
    assert.equal(exitStatus(build), 0, output(build));
    assert.deepEqual(compiledModules(dir), []);
  });
});
