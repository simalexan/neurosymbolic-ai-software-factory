// One paranoid run of the honest component: the gate's own export, re-checked by the kernels the
// toolchain ships besides Lean's own, and by Doppio where it runs. A wrong proof put into that
// export is rejected. And a changed kit: the gate vouches for no kit but the frozen one.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { after, test } from "node:test";
import { sha256OfBytes } from "../../../src/frozen/hash.ts";
import { REQUEST_FILE } from "../../../src/gate/audit.ts";
import { scrubber } from "../../../src/gate/detail.ts";
import { askDoppio, DOPPIO_DID_NOT_RUN, doppioRuns, withDoppio } from "../../../src/gate/doppio.ts";
import { elanHome, outputOf, runToolchain } from "../../../src/gate/hermetic.ts";
import { readExport } from "../../../src/gate/export-reader.ts";
import { KIT_AUDIT_DIR, KIT_LABEL, KIT_LIBRARY_DIR, KIT_RECORD, listKitFiles } from "../../../src/gate/kit-files.ts";
import { EXPORT_FILE, exportLibrary, NO_SANDBOX_FLAG, runExporter } from "../../../src/gate/kernel-independent.ts";
import { obligationPassed } from "../../../src/gate/outcome.ts";
import { DOPPIO_FILE, DOPPIO_SHA256, TIMEOUT_MS } from "../../../src/gate/pins.ts";
import { defaultPaths, runGate } from "../../../src/gate/run-gate.ts";
import { createTree, hermeticOf, removeTree, writeInto, type Tree } from "../../../src/gate/tree.ts";
import { assemble, check, COMPONENT, dispose, failing, firstFailing, gate, KIT, treesLeft, type Assembly, type GateResult } from "./harness.ts";

type ParanoidRun = { readonly assembly: Assembly; readonly result: GateResult; readonly keptTree: string };

let assembled: Assembly | null = null;
let paranoid: ParanoidRun | null = null;

/** The paranoid run of the honest component takes long: it is made once, with its tree kept. */
function paranoidRun(): ParanoidRun {
  if (paranoid !== null) return paranoid;
  assembled ??= assemble(["bell"]);
  const result = gate("proof", assembled, ["--paranoid", "--keep"]);
  const keptTree = /^gate: the temporary tree is kept at (.+)$/m.exec(result.stderr)?.[1];
  assert.ok(keptTree !== undefined, result.stderr);
  paranoid = { assembly: assembled, result, keptTree };
  return paranoid;
}

after(() => {
  if (assembled !== null) dispose(assembled);
});

test("the honest component is green at the paranoid level, and the check says how the kernels were run", () => {
  const { assembly, result, keptTree } = paranoidRun();
  assert.equal(result.code, 0, result.stdout);
  const { verdict } = result;
  assert.equal(verdict.verdict, "green");
  assert.equal(verdict.level, "paranoid");
  const line = check(verdict, "kernel-independent");
  assert.equal(line.ok, true);
  assert.match(line.detail, /^the gate exported the 6 component modules with everything they depend on \([0-9]+ declaration records, axioms Quot\.sound, propext\); it holds all 6 audited theorems; accepted by Lean default, Lean paranoid, con-leche, con-ron, lean4lean, nanoda; /);
  // Quoted by reports: off Linux the independent kernels had no sandbox.
  const sandbox = process.platform === "linux" ? "run inside Lake's bubblewrap sandbox" : `run with ${NO_SANDBOX_FLAG}: Lake's sandbox needs Linux bubblewrap, so on this machine the checkers ran without one`;
  const runs = doppioRuns(process.platform, process.arch);
  const doppio = runs ? withDoppio({ id: "kernel-independent", ok: true, detail: "" }, process.platform, process.arch, () => null).detail : `; ${DOPPIO_DID_NOT_RUN}`;
  if (runs) assert.equal(doppio.startsWith("; Doppio accepted the same export file (exit 0)"), true);
  assert.equal(line.detail.endsWith(`${sandbox}${doppio}`), true, line.detail);
  // The words above could be printed without asking. The copy that askDoppio makes just before it
  // starts the program is there exactly where Doppio runs, and it is the pinned file.
  const copy = join(keptTree, "helper", "doppio");
  assert.equal(existsSync(copy), runs);
  if (runs) assert.equal(sha256OfBytes(readFileSync(copy)), DOPPIO_SHA256);
  assert.equal(line.detail.includes(assembly.root), false);
  assert.deepEqual(readdirSync(join(assembly.transient, "build")), [basename(keptTree)]);
});

/** The kept tree of the paranoid run, from the paths in the header of src/gate/tree.ts. */
function treeAt(root: string): Tree {
  const ws = join(root, "ws");
  return {
    root,
    ws,
    component: join(ws, "components", COMPONENT),
    snapshot: join(root, "snapshot", COMPONENT),
    library: join(ws, KIT_LABEL, KIT_LIBRARY_DIR),
    auditor: join(ws, KIT_LABEL, KIT_AUDIT_DIR),
    helper: join(root, "helper"),
    home: join(root, "home"),
    lakeCache: join(root, "lake-cache"),
  };
}

test("the export library is the one the pinned toolchain holds, and it changes no byte of the export", () => {
  assert.equal(exportLibrary("/sysroot", "darwin"), "/sysroot/lib/lean/libLake_shared.dylib");
  assert.equal(exportLibrary("/sysroot", "linux"), "/sysroot/lib/lean/libLake_shared.so");

  const { assembly, result, keptTree } = paranoidRun();
  const tree = treeAt(keptTree);
  const hermetic = hermeticOf(tree, elanHome());
  const prefix = runToolchain(hermetic, tree.root, ["lean", "--print-prefix"], TIMEOUT_MS.exportRun);
  const sysroot = outputOf(prefix).stdout.trim();
  assert.notEqual(sysroot, "", outputOf(prefix).stderr);
  const library = exportLibrary(sysroot, process.platform);
  // Without the file the gate interprets the library and only gets slow again: this says so.
  assert.equal(existsSync(library), true, `the toolchain holds no ${basename(library)}`);

  // The modules and the theorems of the gate's own run, from the request it gave the auditor.
  const request = JSON.parse(readFileSync(join(keptTree, REQUEST_FILE), "utf8")) as { componentModules: string[]; obligations: { id: string; theorem: string }[] };
  const audited = request.obligations.filter((obligation) => obligationPassed(result.verdict.checks, obligation.id)).map((obligation) => obligation.theorem);
  assert.equal(request.componentModules.length, 6);
  assert.equal(audited.length, 6);

  const exportWith = (name: string, load: string | null): string => {
    const path = join(assembly.root, name);
    const exported = runExporter(tree, hermetic, sysroot, path, request.componentModules, load);
    assert.equal(exported.kind === "exited" && exported.status === 0, true, outputOf(exported).stderr);
    return path;
  };
  const compiled = exportWith("export-compiled.ndjson", library);
  const interpreted = exportWith("export-interpreted.ndjson", null);
  assert.equal(readFileSync(compiled).equals(readFileSync(interpreted)), true, "the two exports differ");

  const summary = readExport(compiled);
  assert.ok(!("problem" in summary), JSON.stringify(summary));
  assert.deepEqual(audited.filter((name) => !summary.theorems.has(name)), []);
});

test("planted: a proof of another statement put into the export is rejected", (t) => {
  const { assembly, keptTree } = paranoidRun();
  const lines = readFileSync(join(keptTree, EXPORT_FILE), "utf8").split("\n");
  type Theorem = { thm: { type: number; value: number; levelParams: number[] } };
  const theorems = lines.flatMap((line, at) => (line.startsWith('{"thm":') ? [{ at, record: JSON.parse(line) as Theorem }] : []));
  const last = theorems.at(-1);
  assert.ok(last !== undefined, "the export holds no theorem");
  const changed = last.record;
  // A donor with no universe parameter and another statement: its proof is well formed where it is
  // put, and the one thing wrong with it is what it proves.
  assert.deepEqual(changed.thm.levelParams, []);
  const donor = theorems.findLast(({ record }) => record.thm.levelParams.length === 0 && record.thm.type !== changed.thm.type)?.record;
  assert.ok(donor !== undefined, `none of ${theorems.length} theorems can lend its proof`);
  changed.thm.value = donor.thm.value;
  lines[last.at] = JSON.stringify(changed);

  // A tree of its own: the kept one may already hold helper/doppio, which is never written twice.
  const tree = createTree(join(assembly.root, "changed-export"), COMPONENT);
  try {
    writeInto(tree.root, EXPORT_FILE, lines.join("\n"));
    const exportPath = join(tree.root, EXPORT_FILE);
    const conLeche = runToolchain(hermeticOf(tree, elanHome()), tree.root, ["con-leche", exportPath], TIMEOUT_MS.independentKernels);
    const said = `${outputOf(conLeche).stdout}\n${outputOf(conLeche).stderr}`;
    assert.equal(conLeche.kind, "exited", said);
    assert.equal(conLeche.kind === "exited" && conLeche.status !== 0, true, said);
    assert.match(said, /type[ _-]?mismatch/i);

    if (!doppioRuns(process.platform, process.arch)) {
      t.diagnostic("Doppio was not asked: it needs x86-64 Linux");
      return;
    }
    const problem = askDoppio(join(KIT, DOPPIO_FILE), DOPPIO_SHA256, tree, exportPath, scrubber([]));
    assert.equal(problem?.startsWith("Doppio rejected the export"), true, String(problem));
  } finally {
    removeTree(tree);
  }
});

test("planted: one changed byte in the kit library turns the gate red at `kit`, and nothing is compiled against it", () => {
  const assembly = assemble(["bell"]);
  try {
    // A copy of the kit's frozen files with its record, then a definition of the library quietly changed.
    const kit = join(assembly.root, "kit");
    for (const path of [...listKitFiles(KIT), KIT_RECORD]) {
      mkdirSync(dirname(join(kit, path)), { recursive: true });
      cpSync(join(KIT, path), join(kit, path));
    }
    const statements = join(kit, "lean", "Factory", "Statements.lean");
    const text = readFileSync(statements, "utf8");
    assert.equal(text.includes("¬ bad (M.run M.init es)"), true);
    writeFileSync(statements, text.replace("¬ bad (M.run M.init es)", "True"));

    const paths = { ...defaultPaths(assembly.componentsDir), kit, transient: assembly.transient };
    const { verdict } = runGate({ gate: "proof", component: COMPONENT, paranoid: false, keep: false }, paths);
    assert.equal(verdict.verdict, "red");
    assert.equal(firstFailing(verdict), "kit");
    assert.equal(check(verdict, "kit").detail, "lean/Factory/Statements.lean has changed since the kit was frozen");
    assert.deepEqual(failing(verdict), ["kit", "build", "audit", "kernel", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "build").detail, "not run: kit failed");
    assert.deepEqual(treesLeft(assembly), []);
  } finally {
    dispose(assembly);
  }
});
