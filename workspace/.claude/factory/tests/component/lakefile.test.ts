import assert from "node:assert/strict";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listComponentFiles } from "../../src/component/files.ts";
import { checkLakefile, folderLakefile, lakePackageName, LEAN_MEMORY_CAP_MB, renderLakefile, writeLakefile } from "../../src/component/lakefile.ts";
import { checkLayout } from "../../src/component/layout.ts";
import { REQUIRED_FROZEN } from "../../src/component/manifest.ts";
import { withTempDir, writeFiles } from "./helpers.ts";

const EXPECTED = `name = "component-bell"
defaultTargets = ["Component"]

[[require]]
name = "factory"
path = "../../.claude/factory/lean"

[[lean_lib]]
name = "Component"
roots = [
  "Certs.Q1_all",
  "Impl",
  "Spec",
]
weakLeanArgs = ["-M", "4096"]
`;

test("the lakefile is exactly this text and nothing else", () => {
  assert.equal(renderLakefile("bell", ["Spec", "Impl", "Certs.Q1_all"]), EXPECTED);
});

test("the text does not depend on the order the modules are given in", () => {
  assert.equal(renderLakefile("bell", ["Certs.Q1_all", "Spec", "Impl"]), EXPECTED);
  assert.equal(renderLakefile("bell", ["Impl", "Certs.Q1_all", "Spec"]), EXPECTED);
});

test("no module gives an empty list of roots", () => {
  assert.match(renderLakefile("bell", []), /\nroots = \[\]\nweakLeanArgs = \["-M", "4096"\]\n$/);
});

test("every Lean process of the library is capped in memory, by one fixed line of the lean_lib table", () => {
  const text = renderLakefile("payments-webhook", ["Spec", "Model", "Certs.Q1_all"]);
  assert.equal(LEAN_MEMORY_CAP_MB, 4096);
  assert.equal(text.split("\n").filter((line) => line.includes("LeanArgs")).join("|"), 'weakLeanArgs = ["-M", "4096"]');
  // The line sits in the [[lean_lib]] table, after its last key: nothing follows it that could open another table.
  assert.equal(text.endsWith(']\nweakLeanArgs = ["-M", "4096"]\n'), true);
  assert.equal(text.indexOf("[[lean_lib]]") < text.indexOf("weakLeanArgs"), true);
});

test('the Lake package is not named after the component alone, so a component called "factory" keeps its kit dependency', () => {
  assert.equal(lakePackageName("factory"), "component-factory");
  assert.match(renderLakefile("factory", ["Spec"]), /^name = "component-factory"\n/);
});

test("the only things that vary are the component name and the module list", () => {
  const fixed = (text: string): string => text.replace(/^name = "component-[a-z0-9-]+"$/m, "").replace(/^ {2}"[A-Za-z0-9_'.]+",\n/gm, "");
  assert.equal(fixed(renderLakefile("payments-webhook", ["Spec", "Verdict", "Wrong", "Model", "Certs.Q9_dedupe"])), fixed(EXPECTED));
  // weakLeanArgs is there once, with the fixed memory cap and nothing else; the test above pins the line.
  for (const banned of ["buildDir", "leanOptions", "moreLeanArgs", "moreLeancArgs", "weakLeancArgs", "moreLinkArgs", "srcDir", "packagesDir", "plugins", "dynlibs", "enableArtifactCache", "git", "globs"]) {
    assert.equal(EXPECTED.includes(banned), false, banned);
  }
});

test("a name that could smuggle text into the file is refused", () => {
  for (const component of ["", "Bell", "a b", 'x"\nleanOptions = {}', "../x"]) assert.throws(() => renderLakefile(component, ["Spec"]), TypeError, JSON.stringify(component));
  for (const name of ["", "Spec lean", 'Spec",\n  "Evil', "Spec.", "1x", "Certs/Q1_all", "Spec\n"]) assert.throws(() => renderLakefile("bell", [name]), TypeError, JSON.stringify(name));
  assert.throws(() => renderLakefile("bell", ["Spec", "Spec"]), /listed twice/);
  assert.throws(() => renderLakefile("bell", ["Factory"]), /kit's prefix/);
  assert.throws(() => renderLakefile("bell", ["Factory.Machine"]), /kit's prefix/);
  assert.doesNotThrow(() => renderLakefile("bell", ["Factory2", "Spec'"]));
});

test("the folder's lakefile lists every Lean module present, which is the evidence gate's list", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "Impl.lean": "", "Model.lean": "", "Certs/Q1_all.lean": "", "goals.md": "", "Stray.lean": "" });
    const { files } = listComponentFiles(dir, { frozen: REQUIRED_FROZEN });
    assert.equal(folderLakefile("bell", files), renderLakefile("bell", ["Certs.Q1_all", "Impl", "Model", "Spec"]));
  });
});

test("the folder's lakefile is checked byte for byte", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "", "Impl.lean": "" });
    const { files } = listComponentFiles(dir, { frozen: REQUIRED_FROZEN });
    assert.deepEqual(checkLakefile(dir, "bell", files), { ok: false, detail: "lakefile.toml is missing" });

    const text = renderLakefile("bell", ["Impl", "Spec"]);
    writeFileSync(join(dir, "lakefile.toml"), text);
    assert.deepEqual(checkLakefile(dir, "bell", files), { ok: true, detail: "lakefile.toml is the generated text" });

    // Planted wrong inputs: each still builds the same modules, and each is refused.
    for (const tampered of [`${text}\n`, text.replace("\n\n[[require]]", '\nbuildDir = "/tmp/planted"\n\n[[require]]'), `${text}[leanOptions]\ndebug.skipKernelTC = true\n`, text.replaceAll("\n", "\r\n"), text.slice(0, -1), text.replace("component-bell", "component-alarm")]) {
      writeFileSync(join(dir, "lakefile.toml"), tampered);
      assert.deepEqual(checkLakefile(dir, "bell", files), { ok: false, detail: "lakefile.toml differs from the generated text" });
    }
  });
});

test("adding a module makes the old lakefile stale, and writing brings it back", () => {
  withTempDir((dir) => {
    writeFiles(dir, { "Spec.lean": "" });
    let files = listComponentFiles(dir, { frozen: REQUIRED_FROZEN }).files;
    assert.deepEqual(writeLakefile(dir, "bell", files), { ok: true, changed: true, detail: "wrote lakefile.toml" });
    assert.deepEqual(writeLakefile(dir, "bell", files), { ok: true, changed: false, detail: "lakefile.toml already is the generated text" });

    writeFiles(dir, { "Certs/Q1_all.lean": "" });
    files = listComponentFiles(dir, { frozen: REQUIRED_FROZEN }).files;
    assert.equal(checkLakefile(dir, "bell", files).ok, false);
    assert.equal(writeLakefile(dir, "bell", files).changed, true);
    assert.equal(readFileSync(join(dir, "lakefile.toml"), "utf8"), renderLakefile("bell", ["Certs.Q1_all", "Spec"]));
  });
});

test("a lakefile.toml that is a symlink is neither accepted nor written through", () => {
  withTempDir((dir) => {
    const component = join(dir, "bell");
    writeFiles(component, { "Spec.lean": "" });
    writeFileSync(join(dir, "elsewhere.toml"), renderLakefile("bell", ["Spec"]));
    symlinkSync(join(dir, "elsewhere.toml"), join(component, "lakefile.toml"));
    const { files } = listComponentFiles(component, { frozen: REQUIRED_FROZEN });
    assert.deepEqual(checkLakefile(component, "bell", files), { ok: false, detail: "lakefile.toml is a symlink" });
    assert.deepEqual(writeLakefile(component, "bell", files), { ok: false, changed: false, detail: "lakefile.toml is a symlink" });
  });
});

test("the layout check passes on a clean folder and names everything wrong with a dirty one", () => {
  withTempDir((dir) => {
    const component = join(dir, "bell");
    writeFiles(component, { "Spec.lean": "", "Impl.lean": "", "goals.md": "", "world.md": "", "factory.json": "" });
    const manifest = { component: "bell", frozen: REQUIRED_FROZEN };
    writeFileSync(join(component, "lakefile.toml"), renderLakefile("bell", ["Impl", "Spec"]));
    const clean = checkLayout(component, manifest);
    assert.equal(clean.ok, true);
    assert.equal(clean.detail, "6 files, all allowed; lakefile.toml is the generated text");
    assert.equal(clean.files.length, 6);

    writeFiles(component, { "lakefile.lean": "", "Helper.lean": "" });
    writeFileSync(join(component, "lakefile.toml"), "name = \"bell\"\n");
    const dirty = checkLayout(component, manifest);
    assert.equal(dirty.ok, false);
    assert.deepEqual(dirty.problems, [
      "a .lean file outside the allowed set: Helper.lean",
      "lakefile.lean is not allowed (Lake would run it as code and prefer it to lakefile.toml): lakefile.lean",
      "lakefile.toml differs from the generated text",
    ]);
    assert.equal(dirty.detail, "3 problems; first: a .lean file outside the allowed set: Helper.lean");

    const noName = checkLayout(component, { component: "Not A Name", frozen: REQUIRED_FROZEN });
    assert.equal(noName.problems.at(-1), "the lakefile cannot be checked: the manifest's component is not a component name");
  });
});
