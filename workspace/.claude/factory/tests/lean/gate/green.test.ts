// The honest component goes green on both gates, and the gate's answer is a function of the files:
// two runs on two copies in two folders give the same bytes on stdout and in the verdict file.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseVerdict } from "../../../src/report/verdict-file.ts";
import { APPROVED_BY, assemble, check, COMPONENT, dispose, failing, gate, gateOwnIds, gateProcess, KIT, treesLeft } from "./harness.ts";

const WORKSPACE = join(KIT, "..", "..");

const PROOF_IDS = ["toolchain", "kit", "layout", "manifest", "frozen", "approval", "sentences", "scan", "table", "build", "audit", "request", "load", "obligation:top", "obligation:goal:1", "obligation-absent:goal-false:1", "obligation-absent:goal-refuted:1", "obligation:goal:2", "obligation-absent:goal-false:2", "obligation-absent:goal-refuted:2", "obligation:bridge", "obligation:wrong:noDedupe", "obligation:wrong:ringsOnNoise", "spec:Spec.Handler", "spec:Spec.Goals", "spec:Spec.Goal1", "spec:Spec.Goal2", "spec:Spec.Bridge", "conjunction", "doc:Spec.Goal1", "doc:Spec.Goal2", "doc:Spec.Handler.step", "doc:Spec.Sub1", "doc:Spec.Sub2", "doc:Spec.Sub3", "doc:Spec.World.calls", "doc:Spec.World.genuine", "imports", "closed-world", "replay", "flags", "tables", "kernel", "kernel-independent", "frozen-after", "goals", "wrong-versions", "rows"];

test("the honest component is green on the proof gate, and a second copy in another folder gives the same bytes", () => {
  const first = assemble(["bell"]);
  const second = assemble(["bell"]);
  try {
    const a = gateProcess("proof", first);
    const b = gateProcess("proof", second);
    assert.equal(a.code, 0, a.stdout + a.stderr);
    assert.equal(b.code, 0, b.stdout + b.stderr);
    assert.equal(a.stderr, "");

    // Same files, same bytes: on stdout and in the verdict file.
    assert.equal(a.stdout, b.stdout);
    assert.equal(a.json, b.json);

    // Nothing of the machine or of the run is in either: no folder, no duration, no date.
    for (const text of [a.stdout, a.json]) {
      for (const place of [first.root, second.root, homedir(), "/tmp", "/private", "/var/folders", "gate-"]) assert.equal(text.includes(place), false, place);
      assert.equal(/[0-9]+(\.[0-9]+)?m?s\b|\(\d+ms\)|20[0-9]{2}-[0-9]{2}-[0-9]{2}/.test(text), false);
    }

    const lines = a.stdout.split("\n");
    assert.equal(lines.pop(), "");
    assert.equal(lines.pop(), "VERDICT green");
    assert.equal(lines.every((line) => line.startsWith("ok ")), true);

    const parsed = parseVerdict(a.json, { component: COMPONENT, gate: "proof" });
    assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.problems.join("; "));
    if (!parsed.ok) return;
    const verdict = parsed.value;
    assert.deepEqual(verdict.checks.map((line) => line.id), PROOF_IDS);
    assert.deepEqual(lines, verdict.checks.map((line) => `ok ${line.id} ${line.detail}`));
    assert.deepEqual(gateOwnIds(verdict), ["toolchain", "kit", "layout", "manifest", "frozen", "approval", "sentences", "scan", "table", "build", "audit", "kernel", "kernel-independent", "frozen-after", "goals", "wrong-versions", "rows"]);
    assert.equal(verdict.checks.find((line) => line.id === "approval")?.detail, `approved by ${APPROVED_BY}: 2 goals, 4 frozen files, no behaviour row; goals 1 and 2 approved without rows`);
    assert.equal(verdict.checks.find((line) => line.id === "table")?.detail, "no table (neither connect/table.json nor Table.lean exists)");
    assert.equal(verdict.verdict, "green");
    assert.equal(verdict.level, "standard");
    assert.equal(verdict.lean, "4.36.0");
    assert.deepEqual(verdict.goals, [
      { id: 1, status: "proven" },
      { id: 2, status: "proven" },
    ]);
    assert.deepEqual(verdict.wrong, [
      { name: "noDedupe", goal: 1, proven: true },
      { name: "ringsOnNoise", goal: 2, proven: true },
    ]);
    assert.deepEqual(verdict.answers, []);
    assert.match(verdict.inputs, /^[0-9a-f]{64}$/);
    assert.equal(verdict.checks.find((line) => line.id === "kernel-independent")?.detail, "skipped (standard level)");
    assert.equal(verdict.checks.find((line) => line.id === "build")?.detail, "compiled 6 modules in a fresh tree from the files read: Bridge, Impl, Proofs, Spec, Verdict, Wrong; the kit library is not imported");
    // The compiled doc string of each goal is the person's sentence.
    assert.equal(verdict.checks.find((line) => line.id === "doc:Spec.Goal1")?.detail, `Goal 1: ${readFileSync(join(first.dir, "goals.md"), "utf8").split("\n")[0]?.slice(3)}`);

    // The gate cleans up after itself and leaves the component folder alone.
    assert.deepEqual(treesLeft(first), []);
    assert.equal(existsSync(join(first.dir, ".lake")), false);
    assert.equal(existsSync(join(first.dir, "lake-manifest.json")), false);
  } finally {
    dispose(first);
    dispose(second);
  }
});

test("the honest component with its model and certificates is green on the evidence gate", () => {
  const assembly = assemble(["bell", "bell-model"]);
  try {
    const result = gate("evidence", assembly);
    assert.equal(result.code, 0, result.stdout);
    const { verdict } = result;
    assert.equal(verdict.verdict, "green");
    assert.deepEqual(verdict.answers, [
      { question: "Q1", without: null, answer: "no" },
      { question: "Q1", without: "once", answer: "yes" },
      { question: "Q2", without: null, answer: "no" },
      { question: "Q2", without: "once", answer: "no" },
    ]);
    assert.deepEqual(verdict.goals, []);
    assert.deepEqual(verdict.wrong, []);
    assert.deepEqual(gateOwnIds(verdict), ["toolchain", "kit", "layout", "manifest", "frozen", "approval", "sentences", "scan", "table", "build", "audit", "kernel", "kernel-independent", "frozen-after", "answers"]);
    // Every constant model.json names is declared in module Model: the auditor's own lines, after the obligations.
    assert.deepEqual(
      verdict.checks.filter((line) => line.id.startsWith("declared:")).map((line) => `${line.id} ${line.ok} ${line.detail}`),
      ["Model.State", "Model.Event", "Model.machine", "Model.without_once", "Model.Q1", "Model.Q2"].map((constant) => `declared:${constant} true declared in Model`),
    );
    assert.deepEqual(
      verdict.checks.map((line) => line.id).filter((id) => id.startsWith("obligation")),
      [
        "obligation:answer-no:Q1:all",
        "obligation-absent:answer-yes:Q1:all",
        "obligation-absent:answer-no:Q1:once",
        "obligation:answer-yes:Q1:once",
        "obligation:answer-no:Q2:all",
        "obligation-absent:answer-yes:Q2:all",
        "obligation:answer-no:Q2:once",
        "obligation-absent:answer-yes:Q2:once",
      ],
    );
    assert.match(verdict.checks.find((line) => line.id === "obligation:answer-no:Q1:all")?.detail ?? "", /^theorem Certs\.Q1_all\.answer_no : Factory\.Machine\.Never Model\.State Model\.Event Model\.machine Model\.Q1; axioms: none/);
    assert.equal(verdict.checks.find((line) => line.id === "answers")?.detail, "4 of 4 answers checked by Lean: 3 no, 1 yes");
    assert.match(verdict.checks.find((line) => line.id === "build")?.detail ?? "", /^compiled 11 modules .* the kit library with 9 modules$/);
    assert.match(verdict.checks.find((line) => line.id === "kernel")?.detail ?? "", /^leanchecker replayed every declaration of the 11 component modules, one process each/);
    assert.deepEqual(treesLeft(assembly), []);
  } finally {
    dispose(assembly);
  }
});

test("with --keep the tree stays, and its input list is the verdict's `inputs`, file by file", () => {
  // A component the scan refuses: the gate stops before the build, so this run takes a moment only.
  const assembly = assemble(["bell", "cases/sorry"]);
  try {
    const plain = gate("proof", assembly);
    assert.deepEqual(treesLeft(assembly), []);
    const kept = gate("proof", assembly, ["--keep"]);
    // --keep changes no line and no byte of the verdict.
    assert.equal(kept.stdout, plain.stdout);
    assert.equal(kept.json, plain.json);
    const match = /^gate: the temporary tree is kept at (.+)\n$/.exec(kept.stderr);
    assert.notEqual(match, null, kept.stderr);
    const tree = match?.[1] ?? "";
    assert.equal(tree.startsWith(join(assembly.transient, "build", "gate-")), true);

    const list = readFileSync(join(tree, "inputs.sha256"), "utf8");
    assert.equal(createHash("sha256").update(list).digest("hex"), kept.verdict.inputs);
    const entries = list.split("\n").filter((line) => line !== "").map((line) => ({ sha256: line.slice(0, 64), label: line.slice(66) }));
    assert.deepEqual(entries.map((entry) => entry.label), [...entries.map((entry) => entry.label)].sort());
    assert.equal(entries.some((entry) => entry.label === "lean-toolchain"), true);
    assert.equal(entries.some((entry) => entry.label === ".claude/factory/kit.sha256"), true);
    assert.equal(entries.some((entry) => entry.label === ".claude/factory/lean/Factory/Statements.lean"), true);
    assert.equal(entries.some((entry) => entry.label === ".claude/factory/src/gate/lean/OwnExport.lean"), true);
    // Six Lean files, the manifest, the two sentence files, wrong.json, lakefile.toml and the two records of the freeze.
    assert.equal(entries.filter((entry) => entry.label.startsWith(`components/${COMPONENT}/`)).length, 13);
    assert.equal(entries.some((entry) => entry.label === `components/${COMPONENT}/approval.json`), true);
    assert.equal(entries.some((entry) => entry.label === `components/${COMPONENT}/readback.json`), false);
    // Every line is the SHA-256 of the live file it names: anyone can check the list with shasum.
    for (const entry of entries) {
      const live = entry.label.startsWith("components/") ? join(assembly.componentsDir, entry.label.slice("components/".length)) : join(WORKSPACE, entry.label);
      assert.equal(createHash("sha256").update(readFileSync(live)).digest("hex"), entry.sha256, entry.label);
    }
    // The snapshot is what the text checks read: the same bytes as the folder.
    assert.deepEqual(readFileSync(join(tree, "snapshot", COMPONENT, "Verdict.lean")), readFileSync(join(assembly.dir, "Verdict.lean")));
    // Nothing was compiled: the scan had refused a file.
    assert.equal(existsSync(join(tree, "ws", "components", COMPONENT, "Verdict.lean")), false);
  } finally {
    dispose(assembly);
  }
});

test("a component with a table is green on the proof gate: Table.lean is the generated text, and it compiles and audits as a written file", () => {
  const assembly = assemble(["bell", "bell-table"]);
  try {
    const result = gate("proof", assembly);
    assert.equal(result.code, 0, result.stdout);
    const { verdict } = result;
    assert.equal(verdict.verdict, "green");
    assert.equal(check(verdict, "table").detail, "Table.lean is the text connect/table.json generates (3 rows, 2 input columns, 3 output columns, a fallback)");
    assert.equal(check(verdict, "scan").detail, "7 Lean files, no banned construct");
    assert.equal(check(verdict, "build").detail, "compiled 7 modules in a fresh tree from the files read: Bridge, Impl, Proofs, Spec, Table, Verdict, Wrong; the kit library is not imported");
    // The auditor looks at the Table module like at any written module: its flags and its extension tables.
    assert.equal(check(verdict, "flags").ok && check(verdict, "tables").ok, true);
    assert.match(check(verdict, "kernel").detail, /^leanchecker replayed every declaration of the 7 component modules, one process each/);
  } finally {
    dispose(assembly);
  }
});

test("a Table.lean edited by hand: the only failing ground is `table`, the edit compiles, and no goal counts", () => {
  // The edited row is honest Lean. Nothing but the comparison with the generator's text can see it.
  const edit = (dir: string): void => {
    const text = readFileSync(join(dir, "Table.lean"), "utf8");
    assert.equal(text.includes("rungAfter := true, rings := 1"), true);
    writeFileSync(join(dir, "Table.lean"), text.replace("rungAfter := true, rings := 1", "rungAfter := true, rings := 2"));
  };
  const assembly = assemble(["bell", "bell-table"], { afterFreeze: edit });
  try {
    const result = gate("proof", assembly);
    assert.equal(result.code, 1, result.stdout);
    const { verdict } = result;
    assert.deepEqual(failing(verdict), ["table", "goals", "wrong-versions", "rows"]);
    assert.equal(check(verdict, "table").detail, "Table.lean is not the text connect/table.json generates (first difference at line 34): run connect.ts table for this component");
    assert.equal(check(verdict, "build").ok, true);
    assert.equal(check(verdict, "obligation:top").ok, true);
    assert.equal(check(verdict, "goals").detail, "not established: the check table failed, and no theorem counts on that ground");
    assert.deepEqual(verdict.goals.map((goal) => goal.status), ["unproven", "unproven"]);
  } finally {
    dispose(assembly);
  }
});

test("a component that also freezes Impl.lean is green, and Impl stays a written module to the scan and to the auditor", () => {
  const freezeImpl = (dir: string): void => {
    const manifest = JSON.parse(readFileSync(join(dir, "factory.json"), "utf8")) as { frozen: string[] };
    manifest.frozen.push("Impl.lean");
    writeFileSync(join(dir, "factory.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  };
  const assembly = assemble(["bell"], { beforeFreeze: freezeImpl });
  try {
    const result = gate("proof", assembly);
    assert.equal(result.code, 0, result.stdout);
    const { verdict } = result;
    assert.equal(check(verdict, "frozen").detail, "5 frozen files match frozen.sha256");
    assert.equal(check(verdict, "approval").detail, `approved by ${APPROVED_BY}: 2 goals, 5 frozen files, no behaviour row; goals 1 and 2 approved without rows`);
    // Scanned by its place: its `import Spec` would be refused in the goals file.
    assert.equal(check(verdict, "scan").ok, true);
    // One frozen module, Spec: Impl keeps the checks of a written module.
    assert.match(check(verdict, "request").detail, /^component modules: 6 \(1 frozen\); /);
    assert.match(check(verdict, "flags").detail, / in 5 written or generated modules; /);
    assert.match(check(verdict, "load").detail, /: 1 frozen, 5 written or generated, /);
  } finally {
    dispose(assembly);
  }
});
