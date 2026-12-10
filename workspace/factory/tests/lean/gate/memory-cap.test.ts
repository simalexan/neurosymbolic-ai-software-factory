// The memory cap of the generated lakefile, tried for real on Lake 5.0.0 and Lean 4.36.0.
//
// CLAIM 1. In the gate's build tree every `lean` process Lake starts is given `-M 4096`: the ones
// that compile the component's modules (the generated lakefile) and the ones that compile the kit
// library (the kit's own lakefile).
// CLAIM 2. A module whose proof needs more than the cap fails the build, the gate reports it by
// file in one fixed line, and the same module builds under the cap the kit ships. The cap is
// lowered in the tree for this, to 600 MB: no test here lets a Lean process grow to four gigabytes.
//
// NOT SHOWN HERE: a run that reaches the real cap of 4096 MB; the sum over modules compiled side
// by side, which Lake does not cap; the auditor, leanchecker and the independent kernels, which
// are not Lake builds of the component and are not capped by this line.
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LEAN_MEMORY_CAP_MB, renderLakefile } from "../../../src/component/lakefile.ts";
import { componentModules } from "../../../src/component/modules.ts";
import { kitLibraryModules, LAKE_BUILD_FLAGS, runBuild, writeBuildTree } from "../../../src/gate/build.ts";
import { readComponent } from "../../../src/gate/component-inputs.ts";
import { scrubber } from "../../../src/gate/detail.ts";
import { elanHome, outputOf, runToolchain } from "../../../src/gate/hermetic.ts";
import { checkKit, readKit } from "../../../src/gate/kit-files.ts";
import { manifestCheck, scanCheck, snapshotFiles } from "../../../src/gate/text-checks.ts";
import { createTree, hermeticOf, removeTree } from "../../../src/gate/tree.ts";
import type { GateName } from "../../../src/types.ts";
import { assemble, COMPONENT, dispose, KIT, type Assembly } from "./harness.ts";

const CAP = `"-M", "${LEAN_MEMORY_CAP_MB}"`;

/** The gate's own steps up to the written build tree, for the assembled component. */
function buildTreeOf(assembly: Assembly, gate: GateName) {
  const tree = createTree(assembly.transient, COMPONENT);
  const kit = readKit(KIT);
  assert.equal(checkKit(kit).ok, true);
  const read = readComponent(assembly.dir, COMPONENT, gate, tree.snapshot);
  const files = snapshotFiles(tree.snapshot, manifestCheck(tree.snapshot, gate).manifest);
  const modules = componentModules(files, gate);
  writeBuildTree(tree, COMPONENT, modules, files, read, kit);
  return { tree, kit, read, modules, hermetic: hermeticOf(tree, elanHome()), scrub: scrubber([{ path: tree.root, word: "<tree>" }]) };
}

test("every lean process of the gate's build gets the cap: the component's modules and the kit's", () => {
  const assembly = assemble(["bell", "bell-model"]);
  const built = buildTreeOf(assembly, "evidence");
  try {
    assert.equal(readFileSync(join(built.tree.component, "lakefile.toml"), "utf8").includes(`weakLeanArgs = [${CAP}]`), true);
    assert.equal(readFileSync(join(built.tree.library, "lakefile.toml"), "utf8").includes(`weakLeanArgs = [${CAP}]`), true);
    // -v makes Lake print each command it runs. The gate itself does not pass it; the build is the same.
    const result = runToolchain(built.hermetic, built.tree.component, ["lake", "build", "Component", ...LAKE_BUILD_FLAGS, "-v"], 600_000);
    assert.equal(result.kind === "exited" ? result.status : result.kind, 0, outputOf(result).stdout);
    const commands = outputOf(result)
      .stdout.split("\n")
      .filter((line) => line.startsWith("trace: .> ") && / \S*\/bin\/lean /.test(line));
    const compiled = (command: string): string => / (\S+\.lean) -o /.exec(command)?.[1] ?? "";
    const kitModules = kitLibraryModules(built.kit);
    // One lean process per module, and no other.
    assert.equal(commands.length, built.modules.length + kitModules.length);
    assert.equal(commands.filter((command) => compiled(command).startsWith(built.tree.library)).length, kitModules.length);
    assert.equal(commands.filter((command) => compiled(command).startsWith(built.tree.component)).length, built.modules.length);
    for (const command of commands) assert.match(command, /\/bin\/lean -M 4096 \S+\.lean -o /, compiled(command));
  } finally {
    removeTree(built.tree);
    dispose(assembly);
  }
});

// About 1.5 GB at its peak (measured), and nothing the scan refuses in a written file.
const HUNGRY = "\nset_option maxRecDepth 100000000 in\ntheorem Wrong.hungry : (List.replicate 200000 true).all (fun b => b) = true := by decide +kernel\n";

test("past the cap a module fails with a message the gate reports; under the kit's cap the same module builds", () => {
  const assembly = assemble(["bell"], { beforeFreeze: (dir) => appendFileSync(join(dir, "Wrong.lean"), HUNGRY) });
  const built = buildTreeOf(assembly, "proof");
  try {
    // The whole gate would reach the build with this file: the scan has nothing against it.
    assert.equal(scanCheck(built.read).ok, true, scanCheck(built.read).detail);
    const lakefile = join(built.tree.component, "lakefile.toml");
    const generated = readFileSync(lakefile, "utf8");
    assert.equal(generated, renderLakefile(COMPONENT, built.modules));

    // planted: the cap of this tree lowered to 600 MB, where the honest modules still fit and the hungry one does not.
    assert.equal(generated.includes(CAP), true);
    writeFileSync(lakefile, generated.replace(CAP, '"-M", "600"'));
    const capped = runBuild(built.tree, built.hermetic, built.scrub, built.modules, kitLibraryModules(built.kit));
    assert.equal(capped.check.ok, false);
    // By file, with no line and no count: at the cap Lean reports the error at another declaration,
    // in other words, from one run to the next (both forms were seen for this very file).
    assert.equal(capped.check.detail, "Wrong.lean: Lean stopped at the memory cap the lakefile gives each Lean process (excessive memory consumption detected); a certificate this large needs the chunked shape");

    // The generated text again. Lake compiles what is missing, the hungry module, under the cap the kit ships.
    writeFileSync(lakefile, generated);
    const shipped = runBuild(built.tree, built.hermetic, built.scrub, built.modules, kitLibraryModules(built.kit));
    assert.equal(shipped.check.ok, true, shipped.check.detail);
  } finally {
    removeTree(built.tree);
    dispose(assembly);
  }
});
