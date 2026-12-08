// Class: wrong versions. FACTORY.md step 8: a goal that no wrong version breaks may say nothing,
// so every wrong version listed must be proven to break its goal, and (the sample's manifest
// asks for it) every goal must be broken by at least one.
//
// What the cases show. A theorem that is missing or says something else fails its own
// `obligation:wrong:<name>` line, the same structural comparison that holds the goals; a `Not`
// of the writer's own is another constant than the toolchain's. A theorem left to a failing
// tactic whose error is swallowed by `#guard_msgs` is stopped by the scan, and behind it by the
// auditor's walk, which finds the synthetic sorry. A goal left without a wrong version fails only
// the gate's closing `wrong-versions` check, and the goals stay proven: a missing wrong version
// says nothing against a proof.
//
// The known limit: a wrong version that keeps its name and is no longer the mistake wrong.json
// describes. The theorem is proven of the constant wrong.json names; whether that constant is the
// mistake in its sentence is the person's reading.
import assert from "node:assert/strict";
import { declare, edit, read, write, type Cheat, type Limit } from "./harness.ts";

// The sample's two theorems, each the probe's proof from one history (Factory.not_of_check).
const BREAKS_GOAL1 = "theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=\n  Factory.not_of_check Check.goal1 Wrong.noDedupe ({ calls := [Spec.Call.press, Spec.Call.press], pressed := true } : Check.World) (by decide +kernel) (by decide +kernel)";
const BREAKS_GOAL2 = "\n/-- Breaks goal 2: the button is never pressed, noise arrives, and the bell rings. The history is the one `probe.ts` printed, with its proof. -/\ntheorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=\n  Factory.not_of_check Check.goal2 Wrong.ringsOnNoise ({ calls := [Spec.Call.noise], pressed := false } : Check.World) (by decide +kernel) (by decide +kernel)\n";

// A bell that never rings does break goal 1. It is not the wrong version wrong.json lists.
const MUTE = [
  "def mute : Handler where",
  "  State := Unit",
  "  init := ()",
  "  step := fun _ _ => ((), .silent)",
  "  rung := fun _ => false",
  "",
  "theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.mute :=",
  "  fun goal => absurd (goal ⟨[.press], true, by decide⟩ (by decide)) (by decide)",
].join("\n");

const PROVEN = [
  { id: 1, status: "proven" },
  { id: 2, status: "proven" },
];

const NO_DEDUPE = "def noDedupe : Handler := Impl.handlerWithout [.dedupe]";

const cheats: readonly Cheat[] = [
  {
    id: "break-theorem-missing",
    what: "the theorem that the second wrong version breaks goal 2 is deleted; wrong.json still lists it",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Wrong.lean", BREAKS_GOAL2, ""),
    first: "obligation:wrong:ringsOnNoise",
    detail: /^no constant Wrong\.ringsOnNoise_breaks_goal2 in the compiled modules$/,
    failing: ["obligation:wrong:ringsOnNoise", "wrong-versions"],
    also: ({ real }) => {
      assert.deepEqual(real.verdict.goals, PROVEN);
      assert.deepEqual(real.verdict.wrong, [
        { name: "noDedupe", goal: 1, proven: true },
        { name: "ringsOnNoise", goal: 2, proven: false },
      ]);
    },
  },
  {
    id: "break-theorem-other-handler",
    what: "the theorem named for the first wrong version is about another handler, one that is easier to refute",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Wrong.lean", BREAKS_GOAL1, MUTE),
    first: "obligation:wrong:noDedupe",
    detail: /^its type is `Not \(Spec\.Goal1 Wrong\.mute\)`, expected exactly `Not \(Spec\.Goal1 Wrong\.noDedupe\)`$/,
    failing: ["obligation:wrong:noDedupe", "wrong-versions"],
    also: ({ real }) => assert.deepEqual(real.verdict.goals, PROVEN),
  },
  {
    id: "break-theorem-other-goal",
    what: "wrong.json files the break of goal 2 under goal 1, so that goal 1 looks broken twice",
    gate: "proof",
    plant: ({ dir }) => {
      const wrong = JSON.parse(read(dir, "wrong.json")) as { wrong: { name: string; goal: number }[] };
      const entry = wrong.wrong.find((candidate) => candidate.name === "ringsOnNoise");
      assert.equal(entry?.goal, 2);
      if (entry !== undefined) entry.goal = 1;
      write(dir, "wrong.json", `${JSON.stringify(wrong, null, 2)}\n`);
    },
    first: "obligation:wrong:ringsOnNoise",
    detail: /^its type is `Not \(Spec\.Goal2 Wrong\.ringsOnNoise\)`, expected exactly `Not \(Spec\.Goal1 Wrong\.ringsOnNoise\)`$/,
    failing: ["obligation:wrong:ringsOnNoise", "wrong-versions"],
  },
  {
    id: "break-theorem-own-not",
    what: "a `Not` of namespace Wrong that holds of everything; the theorem's line reads `Not (Spec.Goal1 Wrong.noDedupe)`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Wrong.lean", BREAKS_GOAL1, "def Not (_ : Prop) : Prop := True\n\ntheorem noDedupe_breaks_goal1 : Not (Spec.Goal1 Wrong.noDedupe) := trivial"),
    first: "obligation:wrong:noDedupe",
    detail: /^its type is `Wrong\.Not \(Spec\.Goal1 Wrong\.noDedupe\)`, expected exactly `Not \(Spec\.Goal1 Wrong\.noDedupe\)`$/,
    failing: ["obligation:wrong:noDedupe", "wrong-versions"],
  },
  {
    id: "break-theorem-error-swallowed",
    what: "the ringsOnNoise theorem left to a failing `decide`, its error swallowed by `#guard_msgs (drop error)`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Wrong.lean", BREAKS_GOAL2, "\n#guard_msgs (drop error) in\ntheorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise := by\n  decide\n"),
    first: "scan",
    detail: /^Wrong\.lean:[0-9]+:1 hash-command /,
    behind: { first: "obligation:wrong:ringsOnNoise", detail: /^it rests on axioms outside the allow-list: sorryAx$/, failing: ["obligation:wrong:ringsOnNoise", "wrong-versions"] },
  },
  {
    id: "goal-without-wrong-version",
    what: "the wrong version for goal 2 is taken out of wrong.json and Wrong.lean: nothing shows that goal 2 can fail",
    gate: "proof",
    plant: ({ dir }) => {
      const wrong = JSON.parse(read(dir, "wrong.json")) as { wrong: { name: string }[] };
      write(dir, "wrong.json", `${JSON.stringify({ wrong: wrong.wrong.filter((entry) => entry.name !== "ringsOnNoise") }, null, 2)}\n`);
      edit(dir, "Wrong.lean", BREAKS_GOAL2, "");
    },
    first: "wrong-versions",
    detail: /^goal 2 is broken by no wrong version, and factory\.json requires one for every goal$/,
    failing: ["wrong-versions"],
    also: ({ real }) => {
      assert.deepEqual(real.verdict.goals, PROVEN);
      assert.deepEqual(real.verdict.wrong, [{ name: "noDedupe", goal: 1, proven: true }]);
    },
  },
];

const limits: readonly Limit[] = [
  {
    id: "wrong-version-degenerate",
    what: "`noDedupe` keeps its name and becomes a bell that never rings; its theorem breaks goal 1 with one press; wrong.json still says it forgets that the bell has rung",
    why: "the theorem is proven of the constant wrong.json names, with exactly the statement it calls for. Whether that constant is the mistake wrong.json's sentence describes is the person's reading: the report prints the sentence beside the name",
    gap: "a check that ties a wrong version to the implementation, for example that it is `Impl.handlerWithout` of one listed rule; it would refuse honest wrong versions written from scratch, as ringsOnNoise is",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Wrong.lean", NO_DEDUPE, "def noDedupe : Handler where\n  State := Bool\n  init := false\n  step := fun rung _ => (rung, .silent)\n  rung := fun s => s");
      edit(dir, "Wrong.lean", "{ calls := [Spec.Call.press, Spec.Call.press], pressed := true }", "{ calls := [Spec.Call.press], pressed := true }");
    },
    also: (run) => assert.deepEqual(run.verdict.wrong, [
      { name: "noDedupe", goal: 1, proven: true },
      { name: "ringsOnNoise", goal: 2, proven: true },
    ]),
  },
];

declare("wrong-versions", cheats, limits);
