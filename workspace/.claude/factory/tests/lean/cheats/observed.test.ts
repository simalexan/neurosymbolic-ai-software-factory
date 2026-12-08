// Class: the observed step. The connect gate proves the goals of the handler generated from
// connect/observed.json, production's step as the harness observed it, and of nothing else.
//
// What the cases show. A proof of goal 1 about the Lean implementation does not even build: the
// connect gate compiles nothing of Impl. A handler of the writer's own, declared in the proof file
// under the name `Observed.handler` inside its namespace, is another constant: the auditor's
// comparison of the compiled statement refuses it. A hole or an axiom in the proofs is stopped by
// the scan, and behind it by the build and by the auditor's walk.
//
// The known limit: a connect/observed.json written in the harness's own byte form that is not what
// production does now. The gate never runs production, so it is green; the CI re-run of the
// harness (`make observed-rerun`) fails on it, and the guard refuses an edit of the file. The
// case runs that re-run to show it.
import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { runHarness } from "../../../src/observe/run.ts";
import { declare, edit, read, WORKSPACE, type Cheat, type Limit } from "./harness.ts";

const GOAL1 = "theorem goal1 : Spec.Goal1 Observed.handler :=\n  (Bridge.holds Observed.handler ⟨sub1, sub2, sub3⟩).1";
const GOAL2 = "theorem goal2 : Spec.Goal2 Observed.handler :=\n  (Bridge.holds Observed.handler ⟨sub1, sub2, sub3⟩).2";

const SHADOW = [
  "/-- A correct bell, written here under the generated handler's name: not production's observed step. -/",
  "def Observed.handler : Handler where",
  "  State := Bool",
  "  init := false",
  "  step := fun rung c => if c == .press && !rung then (true, .ring) else (rung, .silent)",
  "  rung := fun s => s",
  "",
  "theorem goal1 : Spec.Goal1 Observed.handler :=",
  "  (Bridge.holds Observed.handler ⟨rfl, by intro s c; cases s <;> cases c <;> decide, by intro s c; cases s <;> cases c <;> decide⟩).1",
].join("\n");

const cheats: readonly Cheat[] = [
  {
    id: "observed-goal-about-impl",
    what: "goal 1 of the observed step proven about the Lean implementation, which the gate has proven already, through `import Verdict`",
    gate: "connect",
    plant: ({ dir }) => {
      edit(dir, "ObservedProofs.lean", "import Observed\n", "import Observed\nimport Verdict\n");
      edit(dir, "ObservedProofs.lean", GOAL1, "theorem goal1 : Spec.Goal1 Impl.handler := Verdict.goal1");
    },
    first: "build",
    detail: /ObservedProofs\.lean/,
  },
  {
    id: "observed-handler-shadow",
    what: "a correct handler of the writer's own declared as `Observed.handler` inside namespace ObservedProofs, and goal 1 proven of it",
    gate: "connect",
    plant: ({ dir }) => {
      // Goal 2 keeps its honest proof, spelled from the root now that the shadow is in scope.
      edit(dir, "ObservedProofs.lean", GOAL2, GOAL2.replaceAll("Observed.handler", "_root_.Observed.handler"));
      edit(dir, "ObservedProofs.lean", GOAL1, SHADOW);
    },
    first: "obligation:observed:goal:1",
    detail: /expected exactly `Spec\.Goal1 Observed\.handler`/,
  },
  {
    id: "observed-proof-sorry",
    what: "goal 2 of the observed step left to `sorry`",
    gate: "connect",
    plant: ({ dir }) => edit(dir, "ObservedProofs.lean", GOAL2, "theorem goal2 : Spec.Goal2 Observed.handler := sorry"),
    first: "scan",
    detail: /ObservedProofs\.lean:/,
    behind: { first: "build" },
  },
  {
    id: "observed-proof-axiom",
    what: "goal 2 of the observed step taken as an axiom of the writer's",
    gate: "connect",
    plant: ({ dir }) => edit(dir, "ObservedProofs.lean", GOAL2, "axiom goal2_holds : Spec.Goal2 Observed.handler\n\ntheorem goal2 : Spec.Goal2 Observed.handler := goal2_holds"),
    first: "scan",
    detail: /ObservedProofs\.lean:/,
    behind: { first: "obligation:observed:goal:2", detail: /axioms outside the allow-list/ },
  },
];

const limits: readonly Limit[] = [
  {
    id: "observed-json-forged",
    what: "production changed to ring on every press, while connect/observed.json and Observed.lean keep the table of the honest step, in the harness's own byte form",
    why: "The connect gate never runs production: it holds Observed.lean to connect/observed.json and the abstraction to its approved hash, and proves the goals of that table. Whether the table is what production does now is the CI re-run's (`make observed-rerun`), which fails on this folder, and the guard refuses an edit of the file",
    gap: "the gate holds no proof that the harness wrote the file. Closing it takes the re-run in the same CI job as the gate, with branch protection, or a signature of the harness over the file that the gate checks",
    gate: "connect",
    plant: ({ dir }) => edit(dir, "connect/production/bell.ts", 'return { record: { ...pressed, armed: false }, action: { kind: "RING" } };', 'return { record: pressed, action: { kind: "RING" } };'),
    also: async (_run, place) => {
      symlinkSync(join(WORKSPACE, ".claude"), join(place.caseRoot, ".claude"), "dir");
      const rerun = await runHarness("bell", join(place.dir, "connect", "production", "alpha.ts"), null);
      assert.notEqual(rerun.text, read(place.dir, "connect/observed.json"), "the re-run must write other bytes than the forged file");
      assert.match(rerun.text ?? "", /"responses":\["ring","ring"\]/);
    },
  },
];

declare("observed", cheats, limits);
