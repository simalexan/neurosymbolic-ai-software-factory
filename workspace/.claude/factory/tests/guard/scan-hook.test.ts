// The scan hook: it looks only at a `.lean` file inside components/, scans it under the class its
// place in the component gives it, and blocks with the findings.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { run, scanEdit } from "../../bin/scan-edited-file.ts";
import { readManifest } from "../../src/component/manifest.ts";
import { scanClass, snapshotFiles } from "../../src/gate/text-checks.ts";
import { editedLeanFile } from "../../src/guard/edited-lean-file.ts";
import { withWorkspace, writeFiles, type Fixture } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "scan-edited-file.ts");
const SORRY = "import Spec\n\ntheorem Proofs.sub1 : True := by\n  sorry\n";
const HONEST = "import Spec\n\ntheorem Proofs.sub1 : True := trivial\n";

function edited(f: Fixture, path: string, tool = "Write"): Record<string, unknown> {
  return { hook_event_name: "PostToolUse", tool_name: tool, tool_input: { file_path: path, content: "…" }, tool_response: { filePath: path }, cwd: f.workspace };
}

test("end to end: a banned construct in a component's Lean file blocks, with the finding and where it is", () => {
  withWorkspace((f) => {
    writeFiles(f.draft, { "Proofs.lean": SORRY });
    const done = spawnSync(process.execPath, [BIN, "--workspace", f.workspace], { input: JSON.stringify(edited(f, join(f.draft, "Proofs.lean"))), cwd: f.root, encoding: "utf8" });
    assert.equal(done.status, 0);
    assert.equal(done.stderr, "");
    const answer = JSON.parse(done.stdout) as { decision?: string; reason?: string };
    assert.deepEqual(Object.keys(answer).sort(), ["decision", "reason"]);
    assert.equal(answer.decision, "block");
    const lines = (answer.reason ?? "").split("\n");
    assert.equal(lines[0], "factory-scan: the scan refuses 1 construct in `components/draft/Proofs.lean` (scanned as a written file). Remove each one; do not reword around it.");
    assert.match(lines[2] ?? "", /^components\/draft\/Proofs\.lean:4:3 sorry /);
    assert.equal(lines.at(-1), "The scan is the first, cheapest layer: a verdict rests on the gate's audit and kernel re-check.");
    // No absolute path in what the agent is told.
    assert.ok(!(answer.reason ?? "").includes(f.root));
  });
});

test("an honest file, and every edit that is not a component's Lean file, pass without a word", () => {
  withWorkspace((f) => {
    writeFiles(f.draft, { "Proofs.lean": HONEST, "notes.md": "sorry\n", "tools/model.ts": "// sorry\n" });
    // The kit's own Lean and its fixtures hold banned constructs on purpose.
    writeFiles(f.workspace, { ".claude/factory/tests/scan/fixtures/cheat.lean": SORRY, ".claude/factory/lean/Factory/Basic.lean": SORRY, "Stray.lean": SORRY });
    writeFiles(f.transient, { "writer/draft/Proofs.lean": SORRY });
    const silent = [
      join(f.draft, "Proofs.lean"),
      join(f.draft, "notes.md"),
      join(f.draft, "tools/model.ts"),
      join(f.workspace, ".claude/factory/tests/scan/fixtures/cheat.lean"),
      join(f.workspace, ".claude/factory/lean/Factory/Basic.lean"),
      join(f.workspace, "Stray.lean"),
      join(f.transient, "writer/draft/Proofs.lean"),
      join(f.draft, "NotThere.lean"),
    ];
    for (const path of silent) assert.equal(scanEdit(edited(f, path), f.workspace), null, path);
    assert.deepEqual(run(["--workspace", f.workspace], JSON.stringify(edited(f, join(f.draft, "Proofs.lean")))), { code: 0, stdout: "", stderr: "" });
    // Other tools and broken inputs are not this hook's business.
    writeFiles(f.draft, { "Bad.lean": SORRY });
    assert.equal(scanEdit(edited(f, join(f.draft, "Bad.lean"), "Read"), f.workspace), null);
    assert.equal(scanEdit(edited(f, join(f.draft, "Bad.lean"), "Bash"), f.workspace), null);
    for (const payload of [null, [], "x", {}, { tool_name: "Write" }, { tool_name: "Write", tool_input: {} }, { tool_name: "Write", tool_input: { file_path: 7 } }, { tool_name: "Write", tool_input: { file_path: "components/draft/Bad.lean" } }]) {
      assert.equal(scanEdit(payload, f.workspace), null, JSON.stringify(payload));
    }
    for (const tool of ["Edit", "MultiEdit", "Write"]) assert.equal(scanEdit(edited(f, join(f.draft, "Bad.lean"), tool), f.workspace)?.decision, "block", tool);
    // A relative path is read from the working directory of the call.
    assert.equal(scanEdit({ tool_name: "Edit", tool_input: { file_path: "components/draft/Bad.lean" }, cwd: f.workspace }, f.workspace)?.decision, "block");
  });
});

test("the class comes from the file's place in the component", () => {
  withWorkspace((f) => {
    const classOf = (path: string): string | undefined => editedLeanFile(edited(f, path), join(f.workspace, "components"))?.fileClass;
    writeFiles(f.draft, { "Certs/Q1_all.lean": "", "Table.lean": "", "Model.lean": "", "Bridge.lean": "" });
    assert.equal(classOf(join(f.draft, "Spec.lean")), "frozen");
    assert.equal(classOf(join(f.draft, "Impl.lean")), "written");
    assert.equal(classOf(join(f.draft, "Bridge.lean")), "written");
    assert.equal(classOf(join(f.draft, "Model.lean")), "written");
    assert.equal(classOf(join(f.draft, "Certs/Q1_all.lean")), "generated");
    // Generated, and scanned as a written file: the gate's `table` check is what holds it to its source.
    assert.equal(classOf(join(f.draft, "Table.lean")), "written");

    // The goals file may be `noncomputable`; a written file may not.
    const noncomputable = "namespace Spec\n\nnoncomputable def limit : Nat := 3\n\nend Spec\n";
    writeFiles(f.draft, { "Spec.lean": noncomputable, "Impl.lean": noncomputable.replaceAll("Spec", "Impl") });
    assert.equal(scanEdit(edited(f, join(f.draft, "Spec.lean")), f.workspace), null);
    assert.match(scanEdit(edited(f, join(f.draft, "Impl.lean")), f.workspace)?.reason ?? "", /components\/draft\/Impl\.lean:3:1 noncomputable /);
    // A certificate holds nothing but `by decide`.
    writeFiles(f.draft, { "Certs/Q1_all.lean": "namespace Certs.Q1_all\n\ntheorem answer_no : True := by\n  simp\n\nend Certs.Q1_all\n" });
    assert.match(scanEdit(edited(f, join(f.draft, "Certs/Q1_all.lean")), f.workspace)?.reason ?? "", /\(scanned as a generated file\)/);
  });
});

/** A factory.json the strict reader accepts, freezing these paths. */
function manifest(component: string, frozen: readonly string[]): string {
  return JSON.stringify({
    factory: 1,
    component,
    implementationType: "Spec.Handler",
    implementation: "Impl.handler",
    goals: [{ id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" }],
    top: { statement: "Spec.Goals", theorem: "Verdict.goals_hold" },
    bridge: null,
    frozen,
    requireWrongVersionPerGoal: true,
  });
}

test("the class is the gate's: by the file's place, whatever factory.json freezes", () => {
  withWorkspace((f) => {
    const frozen = ["Spec.lean", "factory.json", "goals.md", "world.md", "Impl.lean"];
    writeFiles(f.draft, { "factory.json": manifest("draft", frozen), "Certs/Q1_all.lean": "", "Table.lean": "", "Proofs.lean": "" });
    const read = readManifest(f.draft);
    assert.ok(read.ok, read.ok ? "" : read.problems.join("; "));
    // The manifest does freeze Impl.lean; the class does not follow it.
    assert.equal(snapshotFiles(f.draft, read.value).find((file) => file.path === "Impl.lean")?.kind, "frozen");
    for (const file of ["Spec.lean", "Impl.lean", "Proofs.lean", "Table.lean", "Certs/Q1_all.lean"]) {
      const hook = editedLeanFile(edited(f, join(f.draft, file)), join(f.workspace, "components"))?.fileClass;
      assert.equal(hook, scanClass(file), file);
    }
    assert.equal(scanClass("Impl.lean"), "written");
    // planted: scanned as the goals file, a frozen Impl.lean would lose its `import Spec` and
    // could declare a name under `Spec`. Scanned by its place, it is the other way round.
    writeFiles(f.draft, { "Impl.lean": "import Spec\n\ndef Impl.answer : Nat := 1\n" });
    assert.equal(scanEdit(edited(f, join(f.draft, "Impl.lean")), f.workspace), null);
    writeFiles(f.draft, { "Impl.lean": "import Spec\n\ndef Spec.Extra : Nat := 1\n" });
    assert.match(scanEdit(edited(f, join(f.draft, "Impl.lean")), f.workspace)?.reason ?? "", /components\/draft\/Impl\.lean:3:\d+ reserved-namespace /);
    // A factory.json the strict reader refuses changes nothing: the class never came from it.
    writeFiles(f.draft, { "factory.json": "{}", "Impl.lean": "import Spec\n\ndef Impl.answer : Nat := 1\n" });
    assert.equal(scanEdit(edited(f, join(f.draft, "Impl.lean")), f.workspace), null);
    // A Lean file in components/ itself belongs to no component.
    writeFiles(join(f.workspace, "components"), { "Loose.lean": SORRY });
    assert.match(scanEdit(edited(f, join(f.workspace, "components", "Loose.lean")), f.workspace)?.reason ?? "", /\(scanned as a written file\)/);
  });
});

test("the file is found by where it really is: another letter case, a link, a path with `..`", () => {
  withWorkspace((f) => {
    writeFiles(f.draft, { "Proofs.lean": SORRY });
    const reasonOf = (path: string): string => scanEdit(edited(f, path), f.workspace)?.reason ?? "";
    assert.match(reasonOf(join(f.workspace, "components/bell/../draft/Proofs.lean")), /`components\/draft\/Proofs\.lean`/);
    const link = join(f.transient, "writer", "Linked.lean");
    symlinkSync(join(f.draft, "Proofs.lean"), link);
    assert.match(reasonOf(link), /`components\/draft\/Proofs\.lean`/);
    mkdirSync(join(f.root, "outside"));
    writeFileSync(join(f.root, "outside", "Proofs.lean"), SORRY);
    symlinkSync(join(f.root, "outside", "Proofs.lean"), join(f.draft, "Outside.lean"));
    // A link out of components/ is the layout check's business; the file it names is not a component's.
    assert.equal(reasonOf(join(f.draft, "Outside.lean")), "");
    // On a file system that ignores case (macOS), `spec.lean` is the goals file and is scanned as
    // one. Where case counts (Linux), it is another file, shown as it is spelt.
    writeFiles(f.draft, { "Spec.lean": "namespace Spec\n\nnoncomputable def limit : Nat := 3\n\nend Spec\n" });
    const ignoresCase = existsSync(join(f.draft, "spec.lean"));
    const lower = editedLeanFile(edited(f, join(f.draft, "spec.lean")), join(f.workspace, "components"));
    assert.equal(lower?.shown, ignoresCase ? "components/draft/Spec.lean" : "components/draft/spec.lean");
    if (ignoresCase) assert.equal(lower?.fileClass, "frozen");
  });
});

test("many findings are capped, and a file that is not UTF-8 is named", () => {
  withWorkspace((f) => {
    writeFiles(f.draft, { "Proofs.lean": `import Spec\n\n${"theorem t : True := by sorry\n".repeat(40)}` });
    const reason = scanEdit(edited(f, join(f.draft, "Proofs.lean")), f.workspace)?.reason ?? "";
    assert.match(reason, /^factory-scan: the scan refuses 40 constructs in /);
    assert.equal(reason.split("\n").filter((line) => line.startsWith("components/draft/Proofs.lean:")).length, 25);
    assert.match(reason, /… and 15 more: run `node \.claude\/factory\/bin\/scan\.ts components\/draft\/Proofs\.lean` for all of them\./);
    writeFileSync(join(f.draft, "Latin.lean"), Buffer.from([0x64, 0x65, 0x66, 0x20, 0xe9, 0x0a]));
    assert.equal(scanEdit(edited(f, join(f.draft, "Latin.lean")), f.workspace)?.reason, "factory-scan: `components/draft/Latin.lean` cannot be read as UTF-8 text, and Lean reads nothing else. Write the file again as plain UTF-8.");
  });
});

test("input that is not JSON: the hook reports its own failure and blocks nothing", () => {
  withWorkspace((f) => {
    assert.deepEqual(run(["--workspace", f.workspace], "not json"), { code: 1, stdout: "", stderr: "factory-scan: the hook input is not JSON; nothing was scanned\n" });
    assert.equal(run(["--bad"], "{}").code, 2);
    assert.equal(run(["--workspace"], "{}").code, 2);
    const done = spawnSync(process.execPath, [BIN, "--workspace", f.workspace], { input: "not json", encoding: "utf8" });
    assert.equal(done.status, 1);
    assert.equal(done.stdout, "");
  });
});
