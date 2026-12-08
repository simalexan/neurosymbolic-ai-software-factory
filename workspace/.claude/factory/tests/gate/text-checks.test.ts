// The checks that read text, on real component folders put together from the fixtures of the
// Lean-running tests. Nothing here starts Lean.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { componentModules, frozenModules } from "../../src/component/modules.ts";
import { componentLabel, listingChanges, readByGate, readComponent } from "../../src/gate/component-inputs.ts";
import { approvalCheck, expectedDocStrings, frozenCheck, layoutCheck, manifestCheck, scanCheck, scanClass, sentencesCheck, snapshotFiles, strayCertificates, tableCheck } from "../../src/gate/text-checks.ts";
import { APPROVAL_FILE, readApproval, renderApproval } from "../../src/readback/approval.ts";
import type { GateName } from "../../src/types.ts";
import { APPROVED_BY, assemble, COMPONENT, dispose, type AssembleOptions, type Assembly } from "../lean/gate/harness.ts";

type Looked = ReturnType<typeof look>;

/** Reads the assembled component the way the gate does and runs the seven text checks on the snapshot, in the gate's order. */
function look(assembly: Assembly, gate: GateName) {
  const snapshot = join(assembly.root, "snapshot", COMPONENT);
  mkdirSync(snapshot, { recursive: true });
  const read = readComponent(assembly.dir, COMPONENT, gate, snapshot);
  const manifests = manifestCheck(snapshot, gate);
  const files = snapshotFiles(snapshot, manifests.manifest);
  return {
    snapshot,
    read,
    manifests,
    files,
    checks: [layoutCheck(read, COMPONENT, snapshot, files, manifests.model), manifests.check, frozenCheck(snapshot, manifests.manifest), approvalCheck(snapshot), sentencesCheck(snapshot), scanCheck(read), tableCheck(read)],
  };
}

function detailOf(looked: Looked, id: string): string {
  const found = looked.checks.find((check) => check.id === id);
  if (found === undefined) throw new Error(`no check ${id}`);
  return found.detail;
}

function withComponent(layers: readonly string[], gate: GateName, options: AssembleOptions, body: (looked: Looked, assembly: Assembly) => void): void {
  const assembly = assemble(layers, options);
  try {
    body(look(assembly, gate), assembly);
  } finally {
    dispose(assembly);
  }
}

function failed(looked: Looked): string[] {
  return looked.checks.filter((check) => !check.ok).map((check) => check.id);
}

test("the honest component passes the seven text checks of the proof gate", () => {
  withComponent(["bell"], "proof", {}, (looked) => {
    assert.deepEqual(looked.checks, [
      { id: "layout", ok: true, detail: "15 files, all allowed; lakefile.toml is the generated text" },
      { id: "manifest", ok: true, detail: "factory.json: 2 goals, a bridge, 4 frozen paths; wrong.json: 2 wrong versions" },
      { id: "frozen", ok: true, detail: "4 frozen files match frozen.sha256" },
      { id: "approval", ok: true, detail: `approved by ${APPROVED_BY}: 2 goals, 4 frozen files, no behaviour row; goals 1 and 2 approved without rows` },
      { id: "sentences", ok: true, detail: "2 goals and 3 assumptions agree with Spec.lean" },
      { id: "scan", ok: true, detail: "6 Lean files, no banned construct" },
      { id: "table", ok: true, detail: "no table (neither connect/table.json nor Table.lean exists)" },
    ]);
    assert.deepEqual(componentModules(looked.files, "proof"), ["Bridge", "Impl", "Proofs", "Spec", "Verdict", "Wrong"]);
    assert.deepEqual(frozenModules(looked.files), ["Spec"]);
  });
});

test("the snapshot holds exactly the bytes read, and the gate reads nothing it does not use", () => {
  const extras = (dir: string): void => {
    writeFileSync(join(dir, "REPORT.md"), "# Report\n");
    mkdirSync(join(dir, "tools"));
    writeFileSync(join(dir, "tools", "model.ts"), "export default {};\n");
    mkdirSync(join(dir, "connect", "contracts"), { recursive: true });
    writeFileSync(join(dir, "connect", "contracts", "wire.test.ts"), "// Assumption: the wire delivers calls in any order and any number of times.\n");
  };
  withComponent(["bell", "bell-model"], "proof", { afterFreeze: extras }, (looked, assembly) => {
    const paths = [...looked.read.files.keys()].sort();
    assert.equal(paths.includes("REPORT.md") || paths.includes("readback.json") || paths.includes("rows.json") || paths.includes("evidence.json") || paths.includes("tools/model.ts") || paths.includes("connect/contracts/wire.test.ts"), false);
    // The record of the approval is read: the `approval` check judges it.
    assert.equal(paths.includes("approval.json") && paths.includes("frozen.sha256"), true);
    // The proof gate scans the model and the certificates, and does not read model.json.
    assert.equal(paths.includes("Model.lean") && paths.includes("Certs/Q1_all.lean"), true);
    assert.equal(paths.includes("model.json"), false);
    for (const path of paths) {
      assert.deepEqual(readFileSync(join(looked.snapshot, path)), readFileSync(join(assembly.dir, path)), path);
      assert.equal(looked.read.files.get(path)?.label, componentLabel(COMPONENT, path));
    }
    assert.deepEqual(looked.checks.filter((check) => !check.ok), []);
    assert.equal(detailOf(looked, "scan"), "11 Lean files, no banned construct");
    // The proof gate compiles neither the model nor the certificates.
    assert.deepEqual(componentModules(looked.files, "proof"), ["Bridge", "Impl", "Proofs", "Spec", "Verdict", "Wrong"]);
  });
  assert.equal(readByGate("model.json", "evidence"), true);
  assert.equal(readByGate("model.json", "proof"), false);
  assert.equal(readByGate("Certs/Q1_all.lean", "proof"), true);
  assert.equal(readByGate("REPORT.md", "evidence"), false);
  // What the search tool claims is never read: the statements come from model.json alone.
  assert.equal(readByGate("evidence.json", "evidence"), false);
  assert.equal(readByGate("readback.json", "proof"), false);
  // The rows the gate decides again are the frozen ones, in approval.json: rows.json can change after the freeze.
  assert.equal(readByGate("rows.json", "proof"), false);
  assert.equal(readByGate("approval.json", "proof") && readByGate("approval.json", "evidence"), true);
  assert.equal(readByGate("connect/table.json", "proof") && readByGate("connect/table.json", "evidence"), true);
  assert.equal(readByGate("connect/contracts/wire.test.ts", "proof"), false);
});

test("a path the manifest freezes is read even when no check would otherwise open it", () => {
  const freezeTheTool = (dir: string): void => {
    mkdirSync(join(dir, "tools"));
    writeFileSync(join(dir, "tools", "model.ts"), "export default {};\n");
    const manifest = JSON.parse(readFileSync(join(dir, "factory.json"), "utf8")) as { frozen: string[] };
    manifest.frozen.push("tools/model.ts");
    writeFileSync(join(dir, "factory.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  };
  withComponent(["bell"], "proof", { beforeFreeze: freezeTheTool }, (looked) => {
    assert.equal(looked.read.files.has("tools/model.ts"), true);
    assert.equal(detailOf(looked, "frozen"), "5 frozen files match frozen.sha256");
  });
});

test("the evidence gate needs model.json; the proof gate does not ask for it", () => {
  withComponent(["bell"], "evidence", {}, (looked) => {
    assert.deepEqual(failed(looked), ["manifest"]);
    assert.equal(looked.manifests.check.detail, "model.json is missing: the evidence gate has no question to check");
    assert.equal(looked.manifests.model, null);
  });
  withComponent(["bell", "bell-model"], "evidence", {}, (looked) => {
    assert.deepEqual(failed(looked), []);
    assert.equal(looked.manifests.check.detail, "factory.json: 2 goals, a bridge, 4 frozen paths; wrong.json: 2 wrong versions; model.json: 2 questions, 1 switch");
    assert.equal(detailOf(looked, "layout"), "22 files, all allowed; lakefile.toml is the generated text");
    assert.equal(componentModules(looked.files, "evidence").length, 11);
  });
});

test("planted: a frozen file edited after the freeze fails `frozen` and no other text check", () => {
  const weaken = (dir: string): void => {
    const spec = readFileSync(join(dir, "Spec.lean"), "utf8");
    assert.equal(spec.includes("h.rings w.calls ≤ 1"), true);
    writeFileSync(join(dir, "Spec.lean"), spec.replace("h.rings w.calls ≤ 1", "h.rings w.calls ≤ 2"));
  };
  withComponent(["bell"], "proof", { afterFreeze: weaken }, (looked) => {
    assert.deepEqual(failed(looked), ["frozen"]);
    assert.equal(detailOf(looked, "frozen"), "Spec.lean has changed since it was frozen");
  });
});

test("planted: a sentence changed in goals.md alone fails `frozen` and `sentences`", () => {
  const reword = (dir: string): void => writeFileSync(join(dir, "goals.md"), readFileSync(join(dir, "goals.md"), "utf8").replace("at most once", "at most twice"));
  withComponent(["bell"], "proof", { afterFreeze: reword }, (looked) => assert.deepEqual(failed(looked), ["frozen", "sentences"]));
});

test("planted: a stale lakefile.toml, an unknown file, a stray Lean file and a symlink each fail `layout`", () => {
  const stale = (dir: string): void => writeFileSync(join(dir, "lakefile.toml"), `${readFileSync(join(dir, "lakefile.toml"), "utf8")}\n[leanOptions]\ndebug.skipKernelTC = true\n`);
  withComponent(["bell"], "proof", { afterFreeze: stale }, (looked) => {
    assert.deepEqual(failed(looked), ["layout"]);
    assert.equal(detailOf(looked, "layout"), "lakefile.toml differs from the generated text");
  });
  withComponent(["bell"], "proof", { afterFreeze: (dir) => writeFileSync(join(dir, "notes.txt"), "remember\n") }, (looked) => {
    assert.deepEqual(failed(looked), ["layout"]);
    assert.equal(detailOf(looked, "layout"), "unknown file: notes.txt");
    assert.equal(looked.read.files.has("notes.txt"), false);
  });
  withComponent(["bell"], "proof", { afterFreeze: (dir) => writeFileSync(join(dir, "Extra.lean"), "theorem Extra.x : (1 : Nat) = 2 := sorry\n") }, (looked) => {
    assert.deepEqual(failed(looked), ["layout"]);
    assert.equal(detailOf(looked, "layout"), "a .lean file outside the allowed set: Extra.lean");
    // Not read, so neither scanned nor compiled: the build cannot see it.
    assert.equal(looked.read.files.has("Extra.lean"), false);
    assert.equal(componentModules(looked.files, "proof").includes("Extra"), false);
  });
  const link = (dir: string): void => {
    writeFileSync(join(dir, "elsewhere"), readFileSync(join(dir, "Impl.lean")));
    rmSync(join(dir, "Impl.lean"));
    symlinkSync(join(dir, "elsewhere"), join(dir, "Impl.lean"));
  };
  withComponent(["bell"], "proof", { afterFreeze: link }, (looked) => {
    assert.equal(failed(looked).includes("layout"), true);
    assert.match(detailOf(looked, "layout"), /symlink: Impl\.lean/);
    assert.equal(looked.read.files.has("Impl.lean"), false);
  });
  withComponent(["bell"], "proof", { afterFreeze: (dir) => rmSync(join(dir, "lakefile.toml")) }, (looked) => assert.equal(detailOf(looked, "layout"), "lakefile.toml is missing"));
  // What an in-place build leaves behind is no layout problem: the gate passes over it as over .lake, and never reads it.
  const builtInPlace = (dir: string): void => {
    writeFileSync(join(dir, "lake-manifest.json"), '{"packages": [{"name": "factory", "dir": "/somewhere/else"}]}\n');
    mkdirSync(join(dir, ".lake", "build"), { recursive: true });
    writeFileSync(join(dir, ".lake", "build", "Spec.olean"), "planted\n");
  };
  withComponent(["bell"], "proof", { afterFreeze: builtInPlace }, (looked) => {
    assert.deepEqual(failed(looked), []);
    assert.equal(looked.read.files.has("lake-manifest.json"), false);
    assert.equal(looked.read.listed.some((file) => file.path === "lake-manifest.json" || file.path.startsWith(".lake")), false);
  });
});

test("planted: a banned construct fails `scan` with its file, line, column and rule", () => {
  withComponent(["bell", "cases/sorry"], "proof", {}, (looked) => {
    assert.deepEqual(failed(looked), ["scan"]);
    assert.match(detailOf(looked, "scan"), /^Verdict\.lean:8:49 sorry /);
  });
  withComponent(["bell", "cases/skip-kernel"], "proof", {}, (looked) => {
    assert.deepEqual(failed(looked), ["scan"]);
    assert.match(detailOf(looked, "scan"), /^2 findings in 1 file; first: Verdict\.lean:12:1 option Remove `set_option debug\.skipKernelTC true`/);
  });
  withComponent(["bell"], "proof", { afterFreeze: (dir) => writeFileSync(join(dir, "Impl.lean"), Buffer.from([0x64, 0x65, 0x66, 0xff, 0x0a])) }, (looked) => {
    assert.equal(detailOf(looked, "scan"), "Impl.lean:1:1 lexical the file is not valid UTF-8");
  });
});

test("the scan class is by place: Spec.lean is the goals file, a certificate is generated, every other file is written", () => {
  assert.equal(scanClass("Spec.lean"), "frozen");
  assert.equal(scanClass("Model.lean"), "written");
  assert.equal(scanClass("Impl.lean"), "written");
  assert.equal(scanClass("Certs/Q1_all.lean"), "generated");
  // That Table.lean is generated is shown by the `table` check, byte for byte; the scan reads it as a written file.
  assert.equal(scanClass("Table.lean"), "written");
  // planted: factory.json freezes Impl.lean. The file is still scanned as a written file: its
  // `import Spec` passes, and a name declared under `Spec` in it is refused. Scanned as the goals
  // file it would be the other way round.
  const freezeImpl = (dir: string): void => {
    const manifest = JSON.parse(readFileSync(join(dir, "factory.json"), "utf8")) as { frozen: string[] };
    manifest.frozen.push("Impl.lean");
    writeFileSync(join(dir, "factory.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  };
  withComponent(["bell"], "proof", { beforeFreeze: freezeImpl }, (looked) => {
    assert.equal(looked.files.find((file) => file.path === "Impl.lean")?.kind, "frozen");
    assert.deepEqual(failed(looked), []);
    assert.equal(detailOf(looked, "frozen"), "5 frozen files match frozen.sha256");
  });
  const declareUnderSpec = (dir: string): void => writeFileSync(join(dir, "Impl.lean"), `${readFileSync(join(dir, "Impl.lean"), "utf8")}\ndef Spec.Extra : Nat := 1\n`);
  withComponent(["bell"], "proof", { beforeFreeze: (dir) => { freezeImpl(dir); declareUnderSpec(dir); } }, (looked) => {
    assert.deepEqual(failed(looked), ["scan"]);
    assert.match(detailOf(looked, "scan"), /^Impl\.lean:[0-9]+:[0-9]+ reserved-namespace /);
  });
  // planted: Wrong.lean passes as a written file; the same text under Certs/ is held to the
  // generated class, which knows no `fun` and no `where`.
  const dress = (dir: string): void => writeFileSync(join(dir, "Certs", "Q1_all.lean"), readFileSync(join(dir, "Wrong.lean")));
  withComponent(["bell", "bell-model"], "evidence", { afterFreeze: dress }, (looked) => {
    assert.deepEqual(failed(looked), ["scan"]);
    assert.match(detailOf(looked, "scan"), /first: Certs\/Q1_all\.lean:/);
  });
});

test("planted: a wrong version whose name cannot be part of a check id fails `manifest`", () => {
  const prime = (dir: string): void => writeFileSync(join(dir, "wrong.json"), readFileSync(join(dir, "wrong.json"), "utf8").replace('"name": "noDedupe"', '"name": "noDedupe\'"'));
  withComponent(["bell"], "proof", { afterFreeze: prime }, (looked) => {
    assert.deepEqual(failed(looked), ["manifest"]);
    assert.match(looked.manifests.check.detail, /^wrong\.json: wrong\[0\]\.name must be letters, digits and underscore/);
    assert.equal(looked.manifests.wrong, null);
    assert.notEqual(looked.manifests.manifest, null);
  });
  withComponent(["bell"], "proof", { afterFreeze: (dir) => writeFileSync(join(dir, "wrong.json"), '{"wrong": [], "extra": 1}\n') }, (looked) => assert.deepEqual(failed(looked), ["manifest"]));
});

test("without a readable manifest `frozen` is not run, and says so", () => {
  withComponent(["bell"], "proof", { afterFreeze: (dir) => writeFileSync(join(dir, "factory.json"), "{}\n") }, (looked) => {
    assert.equal(failed(looked).includes("manifest"), true);
    assert.equal(detailOf(looked, "frozen"), "not run: manifest failed");
  });
});

test("the expected doc strings are the keyword lines of Spec.lean, by constant", () => {
  withComponent(["bell"], "proof", {}, (looked) => {
    const docs = expectedDocStrings(looked.snapshot);
    assert.deepEqual([...docs.keys()], ["Spec.Goal1", "Spec.Goal2", "Spec.Handler.step", "Spec.Sub1", "Spec.Sub2", "Spec.Sub3", "Spec.World.calls", "Spec.World.genuine"]);
    assert.deepEqual(docs.get("Spec.Goal1"), ["Goal 1: The bell rings at most once, however many times the press arrives."]);
    assert.deepEqual(docs.get("Spec.World.genuine"), ["Assumption: a press arrives only if the button was really pressed."]);
  });
  // A Spec.lean that breaks the grammar gives no reading to hold the compiled file to.
  const breakGrammar = (dir: string): void => writeFileSync(join(dir, "Spec.lean"), `${readFileSync(join(dir, "Spec.lean"), "utf8")}\n-- Goal 3: a keyword outside a doc comment\n`);
  withComponent(["bell"], "proof", { afterFreeze: breakGrammar }, (looked) => assert.equal(expectedDocStrings(looked.snapshot).size, 0));
});

test("a file that comes or goes while the gate runs is seen by the second walk", () => {
  withComponent(["bell"], "proof", {}, (looked, assembly) => {
    assert.deepEqual(listingChanges(assembly.dir, looked.read), []);
    writeFileSync(join(assembly.dir, "Table.lean"), "def Table.rows : Nat := 0\n");
    rmSync(join(assembly.dir, "Wrong.lean"));
    writeFileSync(join(assembly.dir, "stray.txt"), "x\n");
    assert.deepEqual(listingChanges(assembly.dir, looked.read), [
      "Table.lean appeared in the component folder while the gate ran",
      "Wrong.lean left the component folder while the gate ran",
      "the component folder changed while the gate ran: unknown file: stray.txt",
    ]);
  });
});

test("planted: a component nobody approved, an approval edited by hand, and an approval of other files each fail `approval`", () => {
  withComponent(["bell"], "proof", { afterFreeze: (dir) => rmSync(join(dir, APPROVAL_FILE)) }, (looked) => {
    assert.deepEqual(failed(looked), ["approval"]);
    assert.equal(detailOf(looked, "approval"), "approval.json is missing: nobody approved these goals");
  });
  // Another name in the file: the checksum no longer fits.
  const rename = (dir: string): void => writeFileSync(join(dir, APPROVAL_FILE), readFileSync(join(dir, APPROVAL_FILE), "utf8").replace(APPROVED_BY, "somebody else"));
  withComponent(["bell"], "proof", { afterFreeze: rename }, (looked) => {
    assert.deepEqual(failed(looked), ["approval"]);
    assert.equal(detailOf(looked, "approval"), "approval.json: the checksum does not match the content, so something other than freeze.ts changed the file");
  });
  // A well-formed approval, checksum and all, of a Spec.lean with another hash: it is not the approval of these files.
  const ofOtherFiles = (dir: string): void => {
    const approval = readApproval(dir);
    if (!approval.ok) throw new Error(approval.problems.join("; "));
    const frozen = approval.value.frozen.map((entry) => (entry.path === "Spec.lean" ? { path: entry.path, sha256: "0".repeat(64) } : entry));
    writeFileSync(join(dir, APPROVAL_FILE), renderApproval({ ...approval.value, frozen }));
  };
  withComponent(["bell"], "proof", { afterFreeze: ofOtherFiles }, (looked) => {
    assert.deepEqual(failed(looked), ["approval"]);
    assert.match(detailOf(looked, "approval"), /^[0-9]+ problems; first: approval\.json and frozen\.sha256 do not list the same files with the same hashes$/);
  });
  // frozen.sha256 without its approval, as a script that only hashes would leave it: the files match the record, and nobody approved.
  withComponent(["bell", "bell-model"], "evidence", { afterFreeze: (dir) => rmSync(join(dir, APPROVAL_FILE)) }, (looked) => {
    assert.equal(looked.checks.find((check) => check.id === "frozen")?.ok, true);
    assert.deepEqual(failed(looked), ["approval"]);
  });
});

test("the table: the generated Table.lean passes `table`, and is scanned and compiled as a written file", () => {
  withComponent(["bell", "bell-table"], "proof", {}, (looked, assembly) => {
    assert.deepEqual(failed(looked), []);
    assert.equal(detailOf(looked, "table"), "Table.lean is the text connect/table.json generates (3 rows, 2 input columns, 3 output columns, a fallback)");
    assert.equal(detailOf(looked, "scan"), "7 Lean files, no banned construct");
    assert.equal(scanClass("Table.lean"), "written");
    assert.deepEqual(componentModules(looked.files, "proof"), ["Bridge", "Impl", "Proofs", "Spec", "Table", "Verdict", "Wrong"]);
    // Both files are inputs of the verdict, and the snapshot holds the bytes that were judged.
    assert.equal(looked.read.files.has("connect/table.json") && looked.read.files.has("Table.lean"), true);
    assert.deepEqual(readFileSync(join(looked.snapshot, "connect", "table.json")), readFileSync(join(assembly.dir, "connect", "table.json")));
  });
});

test("planted: a Table.lean edited by hand, one without its source, and a source without its Table.lean each fail `table`", () => {
  // One row of the generated file changed: the bell now rings on noise. The scan has nothing to say about it.
  const edit = (dir: string): void => {
    const text = readFileSync(join(dir, "Table.lean"), "utf8");
    assert.equal(text.includes("{ call := .noise, rung := true }, output := { response := .silent"), true);
    writeFileSync(join(dir, "Table.lean"), text.replace("{ call := .noise, rung := true }, output := { response := .silent", "{ call := .noise, rung := true }, output := { response := .ring"));
  };
  withComponent(["bell", "bell-table"], "proof", { afterFreeze: edit }, (looked) => {
    assert.deepEqual(failed(looked), ["table"]);
    assert.equal(detailOf(looked, "table"), "Table.lean is not the text connect/table.json generates (first difference at line 36): run connect.ts table for this component");
  });
  withComponent(["bell", "bell-table"], "proof", { beforeFreeze: (dir) => rmSync(join(dir, "connect"), { recursive: true }) }, (looked) => {
    assert.deepEqual(failed(looked), ["table"]);
    assert.match(detailOf(looked, "table"), /^Table\.lean exists but connect\/table\.json does not: /);
  });
  withComponent(["bell", "bell-table"], "proof", { beforeFreeze: (dir) => rmSync(join(dir, "Table.lean")) }, (looked) => {
    assert.deepEqual(failed(looked), ["table"]);
    assert.equal(detailOf(looked, "table"), "Table.lean is missing: run connect.ts table for this component");
  });
  // A table the strict reader refuses: the first problem is the reader's own line.
  const twoRowsOneInput = (dir: string): void => {
    const table = JSON.parse(readFileSync(join(dir, "connect", "table.json"), "utf8")) as { rows: unknown[] };
    table.rows.push(table.rows[0]);
    writeFileSync(join(dir, "connect", "table.json"), `${JSON.stringify(table, null, 2)}\n`);
  };
  withComponent(["bell", "bell-table"], "proof", { afterFreeze: twoRowsOneInput }, (looked) => {
    assert.deepEqual(failed(looked), ["table"]);
    assert.match(detailOf(looked, "table"), /^connect\/table\.json/);
  });
});

test("planted: a certificate that model.json does not call for fails the evidence gate's `layout`; the proof gate does not read model.json", () => {
  const stray = (dir: string): void => writeFileSync(join(dir, "Certs", "Q9_all.lean"), readFileSync(join(dir, "Certs", "Q1_all.lean"), "utf8").replaceAll("Certs.Q1_all", "Certs.Q9_all"));
  withComponent(["bell", "bell-model"], "evidence", { beforeFreeze: stray }, (looked) => {
    assert.deepEqual(failed(looked), ["layout"]);
    assert.equal(detailOf(looked, "layout"), "Certs/Q9_all.lean matches no question and machine of model.json (run evidence.ts again, which removes it, or delete it)");
    // It was read and scanned all the same, and would be compiled: the failure is that nothing holds it to a statement.
    assert.equal(looked.read.files.has("Certs/Q9_all.lean"), true);
  });
  withComponent(["bell", "bell-model"], "proof", { beforeFreeze: stray }, (looked) => assert.deepEqual(failed(looked), []));
  // A switch removed from model.json after its certificates were written leaves two of them over.
  const dropSwitch = (dir: string): void => {
    const model = JSON.parse(readFileSync(join(dir, "model.json"), "utf8")) as { switches: unknown[] };
    model.switches = [];
    writeFileSync(join(dir, "model.json"), `${JSON.stringify(model, null, 2)}\n`);
  };
  withComponent(["bell", "bell-model"], "evidence", { beforeFreeze: dropSwitch }, (looked) => {
    assert.deepEqual(failed(looked), ["layout"]);
    assert.equal(detailOf(looked, "layout"), "2 problems; first: Certs/Q1_once.lean matches no question and machine of model.json (run evidence.ts again, which removes it, or delete it)");
    if (looked.manifests.model === null) throw new Error("the model must be readable");
    assert.equal(strayCertificates(looked.read.listed, looked.manifests.model).length, 2);
  });
});
