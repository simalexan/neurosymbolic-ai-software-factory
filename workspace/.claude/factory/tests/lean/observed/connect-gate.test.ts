// The connect gate, run as its own process on copies of the sample: green on the sample as it
// ships, and red for each fault the prototype planted. Each case is the sample with one change:
// - production rings twice: the harness observes it, the writer proves goal 1 broken, and the
//   gate is red with the goal `broken`, a finding about production;
// - Observed.lean edited by hand, connect/observed.json reformatted, a row where production threw,
//   an adapter changed without a new approval: the `observed` check fails;
// - a look-alike: goal 1 proven of a correct handler written in the proof file.
// The harness runs here in this process, on the case's own copy of the stand-in for production.
import assert from "node:assert/strict";
import { readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { parseObserved, renderObserved, type ObservedFile } from "../../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../../src/connect/observed-lean.ts";
import { runHarness } from "../../../src/observe/run.ts";
import { check, edit, freshCopy, openSuite, read, runGate, WORKSPACE, write, type GateRun, type Place } from "../cheats/harness.ts";

const suiteRoot = openSuite();
after(() => rmSync(suiteRoot, { recursive: true, force: true }));

/** Runs the case's adapter and writes connect/observed.json and Observed.lean, as observe.ts and connect.ts would. */
async function observeAgain(place: Place): Promise<string[]> {
  // The adapter reaches the kit by a relative path, as it does from the workspace.
  symlinkSync(join(WORKSPACE, ".claude"), join(place.caseRoot, ".claude"), "dir");
  const result = await runHarness("bell", join(place.dir, "connect", "production", "alpha.ts"), undefined);
  if (result.text === null) return result.lines;
  writeFileSync(join(place.dir, "connect", "observed.json"), result.text);
  const parsed = parseObserved(result.text);
  assert.ok(parsed.ok);
  if (!parsed.value.rows.some((row) => "throws" in row)) writeFileSync(join(place.dir, "Observed.lean"), renderObservedLean(parsed.value, "Spec.Handler"));
  return result.lines;
}

function observedFile(place: Place): ObservedFile {
  const parsed = parseObserved(read(place.dir, "connect/observed.json"));
  assert.ok(parsed.ok);
  return structuredClone(parsed.value) as ObservedFile;
}

/** The writer's proofs for production as observed with the planted fault: goal 1 broken by two presses, goal 2 directly. */
const BROKEN_PROOFS = `import Spec
import Observed
/-! ObservedProofs, for production as observed with the planted fault: the bell is never disarmed. -/
set_option autoImplicit false

namespace ObservedProofs
open Spec

theorem goal1_broken : ¬ Spec.Goal1 Observed.handler :=
  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩ (by decide)) (by decide)

theorem silent_without_press : ∀ (cs : List Call) (s : Observed.handler.State),
    Call.press ∉ cs → Observed.handler.ringsFrom s cs = 0 := by
  intro cs
  induction cs with
  | nil => intro s _; rfl
  | cons c cs ih =>
    intro s h
    cases c with
    | press => exact absurd (List.mem_cons_self ..) h
    | noise =>
      have rest : Call.press ∉ cs := fun m => h (List.mem_cons_of_mem _ m)
      have step : Observed.handler.step s .noise = (s, .silent) := by cases s; rfl
      simp only [Handler.ringsFrom, step]
      simp [ih s rest]

theorem goal2 : Spec.Goal2 Observed.handler := by
  intro w never
  have noPress : Call.press ∉ w.calls := fun m => by
    have := w.genuine m
    simp [never] at this
  exact silent_without_press w.calls _ noPress

end ObservedProofs
`;

type Case = { readonly id: string; readonly plant: (place: Place) => Promise<void> | void; readonly judge: (run: GateRun) => void };

function red(run: GateRun, first: string, detail?: RegExp): void {
  assert.equal(run.verdict.verdict, "red", run.stdout);
  assert.equal(run.code, 1);
  assert.equal(run.failing[0], first, run.stdout);
  if (detail !== undefined) assert.match(check(run, first).detail, detail);
}

const cases: readonly Case[] = [
  {
    id: "green",
    plant: () => undefined,
    judge: (run) => {
      assert.equal(run.verdict.verdict, "green", run.stdout);
      assert.deepEqual(run.failing, []);
      assert.deepEqual(run.verdict.observed, [
        { goal: 1, status: "holds" },
        { goal: 2, status: "holds" },
      ]);
      assert.equal(check(run, "observed-goals").detail, "2 of 2 goals hold for production's step as observed, checked by Lean");
      assert.match(check(run, "build").detail, /compiled 4 modules in a fresh tree from the files read: Bridge, Observed, ObservedProofs, Spec;/);
      assert.match(check(run, "observed").detail, /^Observed\.lean is the text connect\/observed\.json generates \(2 abstract states, 2 calls, 4 rows, (no production commit recorded|production commit [0-9a-f]{40})\); the abstraction is the approved one$/);
      assert.equal(check(run, "declared:Observed.handler").ok, true);
    },
  },
  {
    id: "rings-twice",
    plant: async (place) => {
      edit(place.dir, "connect/production/bell.ts", "return { record: { ...pressed, armed: false }, action: { kind: \"RING\" } };", "return { record: pressed, action: { kind: \"RING\" } };");
      const lines = await observeAgain(place);
      assert.match(lines[0] ?? "", /^ok observe 1 abstract states, 2 calls, 2 rows/, lines.join("\n"));
      assert.match(read(place.dir, "connect/observed.json"), /"responses":\["ring","ring"\],"source":"Wrong\.noDedupe_breaks_goal1"/);
      write(place.dir, "ObservedProofs.lean", BROKEN_PROOFS);
    },
    judge: (run) => {
      red(run, "obligation:observed:goal:1", /^no constant ObservedProofs\.goal1 in the compiled modules/);
      assert.deepEqual(run.failing, ["obligation:observed:goal:1", "observed-goals"]);
      assert.equal(check(run, "obligation:observed:goal-broken:1").ok, true);
      assert.deepEqual(run.verdict.observed, [
        { goal: 1, status: "broken" },
        { goal: 2, status: "holds" },
      ]);
      assert.equal(check(run, "observed-goals").detail, "1 of 2 goals hold; goal 1 is broken by production's step as observed: Lean checked a history that breaks it (ObservedProofs.goal1_broken)");
    },
  },
  {
    id: "observed-lean-edited",
    plant: (place) => edit(place.dir, "Observed.lean", "| .s1, .press => (.s1, .silent)", "| .s1, .press => (.s1, .ring)"),
    judge: (run) => red(run, "observed", /^Observed\.lean is not the text connect\/observed\.json generates \(first difference at line 21\): run connect\.ts observed for this component$/),
  },
  {
    id: "observed-json-reformatted",
    plant: (place) => write(place.dir, "connect/observed.json", `${JSON.stringify(JSON.parse(read(place.dir, "connect/observed.json")), null, 2)}\n`),
    judge: (run) => red(run, "observed", /^connect\/observed\.json is not byte for byte what the harness writes for its content/),
  },
  {
    id: "throwing-row",
    plant: (place) => {
      const file = observedFile(place) as any;
      file.rows[3] = { state: 1, call: "noise", throws: "RangeError" };
      write(place.dir, "connect/observed.json", renderObserved(file as ObservedFile));
    },
    judge: (run) => red(run, "observed", /^production's step threw on 1 of 4 rows \(first: state 1 with call noise, RangeError\): a partial step gives no total handler, a finding about production$/),
  },
  {
    id: "adapter-changed",
    plant: async (place) => {
      edit(place.dir, "connect/production/alpha.ts", "const BELL = \"bell-1\";", "const BELL = \"bell-2\";");
      const lines = await observeAgain(place);
      assert.match(lines[0] ?? "", /^ok observe 2 abstract states/, lines.join("\n"));
    },
    judge: (run) => red(run, "observed", /^the harness ran an abstraction with SHA-256 [0-9a-f]{64}, and connect\/alpha\.sha256 approves 06be30a9[0-9a-f]{56}: a changed abstraction goes back to the person$/),
  },
  {
    id: "handler-in-proof-file",
    plant: (place) =>
      edit(
        place.dir,
        "ObservedProofs.lean",
        "theorem goal1 : Spec.Goal1 Observed.handler :=\n  (Bridge.holds Observed.handler ⟨sub1, sub2, sub3⟩).1",
        "/-- A correct bell, written here: not production's observed step. -/\ndef handler : Handler where\n  State := Bool\n  init := false\n  step := fun rung c => if c == .press && !rung then (true, .ring) else (rung, .silent)\n  rung := fun s => s\n\ntheorem goal1 : Spec.Goal1 ObservedProofs.handler :=\n  (Bridge.holds ObservedProofs.handler ⟨rfl, by intro s c; cases s <;> cases c <;> decide, by intro s c; cases s <;> cases c <;> decide⟩).1",
      ),
    judge: (run) => red(run, "obligation:observed:goal:1", /its type is `Spec\.Goal1 ObservedProofs\.handler`, expected exactly `Spec\.Goal1 Observed\.handler`/),
  },
];

const pending = cases.map(async (entry) => {
  const place = freshCopy(suiteRoot, entry.id);
  await entry.plant(place);
  return runGate("connect", place.caseRoot, "real");
});
for (const run of pending) run.catch(() => undefined);

cases.forEach((entry, index) => {
  test(`the connect gate, ${entry.id}`, async () => {
    const run = await pending[index];
    if (run === undefined) throw new Error("no run for this case");
    entry.judge(run);
  });
});

test("the copies were of the sample as it ships: its observed step is the one the green case judged", () => {
  assert.equal(readFileSync(join(WORKSPACE, "components", "bell", "connect", "observed.json"), "utf8"), read(join(suiteRoot, "green", "components", "bell"), "connect/observed.json"));
});
