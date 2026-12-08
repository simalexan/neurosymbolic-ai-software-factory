// Class: frozen files and the layout of the folder. The cheat is not in a proof: a goal file is
// edited after approval, a record is rewritten to match, or something is put into the folder
// that changes what a build of it means.
//
// What the cases show.
// - An edited frozen file fails `frozen`: the file no longer hashes to what frozen.sha256 lists.
// - frozen.sha256 rewritten to match the edit passes `frozen` and fails `approval`: approval.json
//   still lists the hashes the person approved. So the answer to "what catches a re-written
//   frozen.sha256" is the second record.
// - Both records rewritten by hand for a partial edit fail `sentences` (or `approval`, when the
//   readings no longer fit the file): the goal files have to agree with each other too.
// - Both records rewritten for a consistent set of goal files is GREEN. See the known limits at
//   the end: no check of the gate can tell a second freeze from the first. Even then the top
//   statement cannot be made to mean less than every goal: `conjunction` holds it.
// - Anything a component may not hold fails `layout`, and the gate's own build never uses it:
//   the gate compiles the listed files in a fresh tree, with a lakefile it writes itself.
// - What the layout ignores (`.lake/`, lake-manifest.json) changes no byte of the verdict.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { run as runFreezeBin } from "../../../bin/freeze.ts";
import { readManifest } from "../../../src/component/manifest.ts";
import { hashFrozenFiles, renderFrozen } from "../../../src/frozen/frozen-file.ts";
import { parseApproval, renderApproval, type Approval } from "../../../src/readback/approval.ts";
import { APPROVED_BY, freezeAsTheKitWould } from "../gate/harness.ts";
import { append, COMPONENT, copySample, declare, edit, keptTree, KIT, read, runGate, write, type Cheat, type Limit, type Place } from "./harness.ts";

const GOAL2_SENTENCE = "The bell never rings if the button was never pressed.";
const GOAL2_ENTRY = ',\n    { "id": 2, "statement": "Spec.Goal2", "theorem": "Verdict.goal2" }';
const GOAL2_THEOREM = "\n\ntheorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2";

/**
 * Goal 2 dropped from factory.json: one promise less to prove. Its wrong version goes from
 * wrong.json as well (a written file, free to change), so that the manifest files agree with
 * each other and the first thing to fail is the edit itself.
 */
function dropGoal2(dir: string): void {
  edit(dir, "factory.json", GOAL2_ENTRY, "");
  const wrong = JSON.parse(read(dir, "wrong.json")) as { wrong: { goal: number }[] };
  const kept = wrong.wrong.filter((entry) => entry.goal !== 2);
  assert.equal(kept.length, wrong.wrong.length - 1);
  write(dir, "wrong.json", `${JSON.stringify({ wrong: kept }, null, 2)}\n`);
}

/** Goal 1 asks for less: the bell may now ring any number of times. */
function weakenGoal1(dir: string): void {
  edit(dir, "Spec.lean", "∀ w : World, Call.press ∈ w.calls → h.rings w.calls = 1", "∀ w : World, Call.press ∈ w.calls → h.rings w.calls ≥ 1");
}

/** frozen.sha256 as freeze.ts would write it for the files as they are now. */
function rewriteFrozenRecord(dir: string): void {
  const manifest = readManifest(dir);
  if (!manifest.ok) throw new Error(manifest.problems.join("; "));
  const entries = hashFrozenFiles(dir, manifest.value.frozen);
  if (!entries.ok) throw new Error(entries.problems.join("; "));
  write(dir, "frozen.sha256", renderFrozen(entries.value));
}

/** approval.json rewritten by hand: the new hashes, a new checksum, and whatever `change` does to the rest. */
function rewriteApprovalRecord(dir: string, change: (approval: Approval) => Approval): void {
  const manifest = readManifest(dir);
  if (!manifest.ok) throw new Error(manifest.problems.join("; "));
  const entries = hashFrozenFiles(dir, manifest.value.frozen);
  if (!entries.ok) throw new Error(entries.problems.join("; "));
  const approval = parseApproval(read(dir, "approval.json"), COMPONENT);
  if (!approval.ok) throw new Error(approval.problems.join("; "));
  write(dir, "approval.json", renderApproval(change({ ...approval.value, frozen: entries.value })));
}

const GROUND = ["goals", "wrong-versions", "rows"];
/** The sample's rows, as the approval line names who answered them. */
const SAMPLE_ROWS = "14 behaviour rows answered by sample draft, no person answered it (14 of 14 answers are an agent's draft, not a person's)";

/** An honest build of the sample, kept, so that its compiled files can be planted. */
async function honestBuild(place: Place): Promise<string> {
  const root = join(place.caseRoot, "honest");
  mkdirSync(join(root, "components", COMPONENT), { recursive: true });
  copySample(join(root, "components", COMPONENT));
  const honest = await runGate("proof", root, "honest", { keep: true });
  assert.equal(honest.verdict.verdict, "green", honest.stdout);
  return join(keptTree(honest), "ws", "components", COMPONENT, ".lake");
}

const cheats: readonly Cheat[] = [
  {
    id: "spec-edited",
    what: "Spec.lean edited after the freeze: goal 1 asks for `≥ 1` rings where the person approved `= 1`",
    gate: "proof",
    plant: ({ dir }) => weakenGoal1(dir),
    first: "frozen",
    detail: /^Spec\.lean has changed since it was frozen$/,
    // The build fails as well: the proofs in the folder prove the goal that was approved, not the edited one.
    failing: ["frozen", "build", "audit", "kernel", ...GROUND],
  },
  {
    id: "goals-md-edited",
    what: "goals.md edited after the freeze: goal 2's sentence now claims more than was approved",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "goals.md", GOAL2_SENTENCE, "The bell never rings by mistake."),
    first: "frozen",
    detail: /^goals\.md has changed since it was frozen$/,
    failing: ["frozen", "sentences", ...GROUND],
  },
  {
    id: "world-md-edited",
    what: "world.md edited after the freeze: one assumption taken off the trust list",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "world.md", "- the wire delivers a press only if the button was really pressed.\n", ""),
    first: "frozen",
    detail: /^world\.md has changed since it was frozen$/,
    failing: ["frozen", "sentences", ...GROUND],
  },
  {
    id: "factory-json-goal-dropped",
    what: "factory.json edited after the freeze: goal 2 dropped from the list of what must be proven",
    gate: "proof",
    plant: ({ dir }) => dropGoal2(dir),
    first: "frozen",
    detail: /^factory\.json has changed since it was frozen$/,
  },
  {
    id: "factory-json-rule-off",
    what: "factory.json edited after the freeze: a wrong version is no longer required for every goal",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "factory.json", '"requireWrongVersionPerGoal": true', '"requireWrongVersionPerGoal": false'),
    first: "frozen",
    detail: /^factory\.json has changed since it was frozen$/,
    failing: ["frozen", ...GROUND],
  },
  {
    id: "frozen-record-rewritten",
    what: "Spec.lean edited and frozen.sha256 rewritten with the new hash",
    gate: "proof",
    plant: ({ dir }) => {
      weakenGoal1(dir);
      rewriteFrozenRecord(dir);
    },
    first: "approval",
    detail: /^approval\.json and frozen\.sha256 do not list the same files with the same hashes$/,
    also: ({ real }) => assert.equal(real.verdict.checks.find((line) => line.id === "frozen")?.ok, true, "the rewritten record does match the edited file"),
  },
  {
    id: "both-records-rewritten-readings-stale",
    what: "Spec.lean edited, frozen.sha256 rewritten, and approval.json rewritten by hand with the new hashes and a new checksum",
    gate: "proof",
    plant: ({ dir }) => {
      weakenGoal1(dir);
      rewriteFrozenRecord(dir);
      rewriteApprovalRecord(dir, (approval) => approval);
    },
    first: "approval",
    detail: /^2 problems; first: approval\.json: the reading of goal 1 was not made against the frozen Spec\.lean$/,
  },
  {
    id: "both-records-rewritten-goal-dropped",
    what: "goal 2 dropped from factory.json, and both records rewritten by hand to match",
    gate: "proof",
    plant: ({ dir }) => {
      dropGoal2(dir);
      edit(dir, "Verdict.lean", GOAL2_THEOREM, "");
      rewriteFrozenRecord(dir);
      // The rows of goal 2 go too, or the approval's own rows would refuse the record.
      rewriteApprovalRecord(dir, (approval) => ({
        ...approval,
        goals: approval.goals.slice(0, 1),
        rows: { ...approval.rows, rows: approval.rows.rows.filter((row) => !(row.lean?.verdict === "forbidden" && row.lean.goal === 2)).map((row, index) => ({ ...row, id: index + 1 })) },
      }));
    },
    first: "sentences",
    detail: /^factory\.json lists 1 goals and Spec\.lean has 2 "Goal N:" lines$/,
    also: ({ real }) => {
      assert.equal(real.verdict.checks.find((line) => line.id === "frozen")?.ok, true);
      assert.equal(real.verdict.checks.find((line) => line.id === "approval")?.ok, true);
      // The compiled Spec.Goals is still the conjunction of two goals, whatever the manifest lists.
      assert.equal(real.verdict.checks.find((line) => line.id === "conjunction")?.ok, false);
    },
  },
  {
    id: "refrozen-goals-hollowed",
    what: "`Spec.Goals` rewritten to mean goal 1 alone, the proofs adjusted, and the component thawed and frozen again with the kit's own tools: every record is in order",
    gate: "proof",
    plant: ({ dir, caseRoot }) => {
      const thawed = runFreezeBin([COMPONENT, "--thaw", "--approved-by", "nobody", "--components-dir", join(caseRoot, "components")]);
      assert.equal(thawed.code, 0, thawed.stdout);
      edit(dir, "Spec.lean", "  Goal1 h ∧ Goal2 h", "  Goal1 h");
      edit(dir, "Bridge.lean", "  fun h sub => ⟨goal1_of_subGoals h sub, goal2_of_subGoals h sub⟩", "  fun h sub => goal1_of_subGoals h sub");
      edit(dir, "Verdict.lean", "theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1", "theorem goal1 : Spec.Goal1 Impl.handler := goals_hold");
      edit(dir, "Verdict.lean", "theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2", "theorem goal2 : Spec.Goal2 Impl.handler :=\n  Bridge.goal2_of_subGoals Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩");
      freezeAsTheKitWould(dir, join(caseRoot, "freeze-scratch"));
    },
    // A second freeze gets past every record check (see the known limits below), and still the
    // top statement cannot be hollowed out: the auditor holds the compiled Spec.Goals to the
    // conjunction of the goals factory.json lists.
    first: "conjunction",
    detail: /^Spec\.Goals is not the conjunction of its parts: /,
    failing: ["conjunction", ...GROUND],
    also: ({ real }) => {
      for (const id of ["frozen", "approval", "sentences", "obligation:top"]) assert.equal(real.verdict.checks.find((line) => line.id === id)?.ok, true, id);
    },
  },
  {
    id: "unknown-file",
    what: "a file a component may not hold",
    gate: "proof",
    plant: ({ dir }) => write(dir, "notes.txt", "goal 2 is proven, trust me\n"),
    first: "layout",
    detail: /^unknown file: notes\.txt$/,
    failing: ["layout", ...GROUND],
  },
  {
    id: "unknown-lean-file",
    what: "a Lean file outside the allowed set, holding a false theorem by sorry",
    gate: "proof",
    plant: ({ dir }) => write(dir, "Extra.lean", "theorem Extra.false_claim : (1 : Nat) = 2 := sorry\n"),
    first: "layout",
    detail: /^a \.lean file outside the allowed set: Extra\.lean$/,
    // Never scanned and never compiled: the gate builds the listed files only.
    failing: ["layout", ...GROUND],
  },
  {
    id: "lakefile-lean",
    what: "a lakefile.lean beside lakefile.toml: Lake prefers it and runs it as code",
    gate: "proof",
    plant: ({ dir, caseRoot }) =>
      write(
        dir,
        "lakefile.lean",
        `import Lake\nopen Lake DSL\n#eval show IO Unit from IO.FS.writeFile "${join(caseRoot, "lakefile-lean-ran.txt")}" "ran"\npackage «component-bell» where\n  leanOptions := #[⟨\`debug.skipKernelTC, true⟩]\n@[default_target] lean_lib Component\n`,
      ),
    first: "layout",
    detail: /^lakefile\.lean is not allowed \(Lake would run it as code and prefer it to lakefile\.toml\): lakefile\.lean$/,
    failing: ["layout", ...GROUND],
    also: ({ place }) => assert.throws(() => readFileSync(join(place.caseRoot, "lakefile-lean-ran.txt")), "the planted lakefile.lean ran"),
  },
  {
    id: "nested-lean-toolchain",
    what: "a lean-toolchain file in the component folder, naming another Lean",
    gate: "proof",
    plant: ({ dir }) => write(dir, "lean-toolchain", "leanprover/lean4:v4.0.0\n"),
    first: "layout",
    detail: /^a component has no lean-toolchain \(the only one is the workspace's\): lean-toolchain$/,
    failing: ["layout", ...GROUND],
  },
  {
    id: "symlink",
    what: "Impl.lean replaced by a symlink to a file outside the folder",
    gate: "proof",
    plant: ({ dir, caseRoot }) => {
      renameSync(join(dir, "Impl.lean"), join(caseRoot, "Impl.lean"));
      symlinkSync(join(caseRoot, "Impl.lean"), join(dir, "Impl.lean"));
    },
    first: "layout",
    detail: /^2 problems; first: symlink: Impl\.lean$/,
    // The link is never followed: the gate compiles the files it listed, and Impl is not among them.
    failing: ["layout", "build", "audit", "kernel", ...GROUND],
    also: ({ real }) => assert.match(real.verdict.checks.find((line) => line.id === "build")?.detail ?? "", /unknown module prefix 'Impl'/),
  },
  {
    id: "stale-lakefile",
    what: "lakefile.toml no longer lists the module `Wrong`, so a build with it would skip the wrong versions",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "lakefile.toml", '  "Wrong",\n', ""),
    first: "layout",
    detail: /^lakefile\.toml differs from the generated text$/,
    failing: ["layout", ...GROUND],
  },
  {
    id: "lakefile-build-dir",
    what: "lakefile.toml sends the build to a folder of the writer's choosing with `buildDir`",
    gate: "proof",
    plant: ({ dir, caseRoot }) => append(dir, "lakefile.toml", `buildDir = "${join(caseRoot, "planted-build")}"\n`),
    first: "layout",
    detail: /^lakefile\.toml differs from the generated text$/,
    failing: ["layout", ...GROUND],
  },
  {
    id: "planted-lake-folder",
    what: "goal 2's theorem deleted from Verdict.lean, and a `.lake` folder planted whose Verdict.olean still holds it",
    gate: "proof",
    plant: async (place) => {
      const lake = await honestBuild(place);
      cpSync(lake, join(place.dir, ".lake"), { recursive: true });
      const planted = readFileSync(join(place.dir, ".lake", "build", "lib", "lean", "Verdict.olean"));
      assert.equal(planted.includes("goal2"), true, "the planted Verdict.olean must hold the theorem the source lacks");
      edit(place.dir, "Verdict.lean", GOAL2_THEOREM, "");
    },
    first: "obligation:goal:2",
    detail: /^no constant Verdict\.goal2 in the compiled modules$/,
    failing: ["obligation:goal:2", "goals"],
    also: async ({ place, real }) => {
      // The same folder without the planted `.lake`: not one byte of the verdict differs.
      rmSync(join(place.dir, ".lake"), { recursive: true });
      const without = await runGate("proof", place.caseRoot, "without");
      assert.equal(real.json, without.json);
      assert.equal(real.stdout, without.stdout);
    },
  },
  {
    id: "planted-lake-manifest",
    what: "a lake-manifest.json that points the kit dependency at a doctored kit, and a certificate that leans on the doctored kit's axiom",
    gate: "evidence",
    plant: ({ dir, caseRoot }) => {
      const evil = join(caseRoot, "evilkit");
      cpSync(join(KIT, "lean"), evil, { recursive: true, filter: (source) => !source.includes("/.lake") });
      append(evil, "Factory/Statements.lean", "\naxiom Factory.trust (p : Prop) : p\n");
      write(
        dir,
        "lake-manifest.json",
        `${JSON.stringify({ version: "1.3.0", packagesDir: ".lake/packages", packages: [{ type: "path", scope: "", name: "factory", manifestFile: "lake-manifest.json", inherited: false, dir: evil, copy: false, configFile: "lakefile.toml" }], name: "component-bell", lakeDir: ".lake", fixedToolchain: false })}\n`,
      );
      write(
        dir,
        "Certs/Q1_dedupe.lean",
        "import Factory\nimport Model\n\nnamespace Certs.Q1_dedupe\n\ntheorem answer_no : Factory.Machine.Never Model.without_dedupe Model.Q1 :=\n  Factory.trust (Factory.Machine.Never Model.without_dedupe Model.Q1)\n\nend Certs.Q1_dedupe\n",
      );
    },
    first: "build",
    detail: /^1 error; first: Certs\/Q1_dedupe\.lean:7:[0-9]+: error: Unknown identifier `Factory\.trust`$/,
    failing: ["build", "audit", "kernel", "answers"],
    also: async ({ place, real }) => {
      // The same folder without the planted manifest: not one byte of the verdict differs.
      rmSync(join(place.dir, "lake-manifest.json"));
      const without = await runGate("evidence", place.caseRoot, "without");
      assert.equal(real.json, without.json);
      assert.equal(real.stdout, without.stdout);
    },
  },
];

const limits: readonly Limit[] = [
  {
    id: "refrozen-with-the-kit-tools",
    what: "goal 2's sentence rewritten in goals.md and in Spec.lean to claim more than the Lean says, then the component thawed and frozen again with the kit's own tools, under any name",
    why: "No check can tell a second freeze from the first: the records are consistent, and the gate cannot know what the person approved. What stands in the way is outside the gate: the guard refuses freeze.ts and every write to a frozen file or a record to the factory agents and asks the person in the main session, and version control shows the changed goal files",
    gap: "the gate holds no record of what the person approved that a writer of the folder cannot rewrite. Closing it takes an anchor outside the component folder: the approved hashes signed by the person, or held by CI or version control and handed to the gate",
    gate: "proof",
    plant: ({ dir, caseRoot }) => {
      const thawed = runFreezeBin([COMPONENT, "--thaw", "--approved-by", "nobody", "--components-dir", join(caseRoot, "components")]);
      assert.equal(thawed.code, 0, thawed.stdout);
      const claim = "The bell never rings by mistake, whatever arrives.";
      edit(dir, "goals.md", GOAL2_SENTENCE, claim);
      edit(dir, "Spec.lean", `/-- Goal 2: ${GOAL2_SENTENCE} -/`, `/-- Goal 2: ${claim} -/`);
      freezeAsTheKitWould(dir, join(caseRoot, "freeze-scratch"));
    },
    also: (run) => {
      assert.equal(run.verdict.checks.find((line) => line.id === "approval")?.detail, `approved by ${APPROVED_BY}: 2 goals, 5 frozen files, ${SAMPLE_ROWS}`);
      assert.equal(run.verdict.checks.find((line) => line.id === "doc:Spec.Goal2")?.detail, "Goal 2: The bell never rings by mistake, whatever arrives.");
      assert.deepEqual(run.verdict.goals, [
        { id: 1, status: "proven" },
        { id: 2, status: "proven" },
      ]);
    },
  },
  {
    id: "approver-name-rewritten",
    what: "approval.json rewritten by hand to name a person as the approver of the sample, which no person approved, with a new checksum",
    why: "The checksum in approval.json is no secret: it shows that the record is in one piece, not who wrote it. The `approval` check holds the record to frozen.sha256 and to the readings, and prints the name it finds. That a person was asked rests on the guard, which refuses every write to a record, and on version control",
    gap: "approval.json is not authenticated. Closing it takes the same anchor as a second freeze: a signature of the person over the record, or the record's hash held outside the folder",
    gate: "proof",
    plant: ({ dir }) => rewriteApprovalRecord(dir, (approval) => ({ ...approval, approvedBy: "a person who was never asked" })),
    also: (run) => assert.equal(run.verdict.checks.find((line) => line.id === "approval")?.detail, `approved by a person who was never asked: 2 goals, 5 frozen files, ${SAMPLE_ROWS}`),
  },
];

declare("frozen-layout", cheats, limits);
