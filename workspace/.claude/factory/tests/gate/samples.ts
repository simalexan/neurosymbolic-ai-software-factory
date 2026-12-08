// Sample manifests and check lines shared by the gate's fast tests. The names are the bell
// component's, the same the Lean-running tests compile.
import type { Check, Manifest, ModelFile, WrongVersions } from "../../src/types.ts";
import type { RequestContext } from "../../src/gate/audit-request.ts";

export const MANIFEST: Manifest = {
  factory: 1,
  component: "bell",
  implementationType: "Spec.Handler",
  implementation: "Impl.handler",
  goals: [
    { id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" },
    { id: 2, statement: "Spec.Goal2", theorem: "Verdict.goal2" },
  ],
  top: { statement: "Spec.Goals", theorem: "Verdict.goals_hold" },
  bridge: { statement: "Spec.Bridge", theorem: "Bridge.holds" },
  frozen: ["Spec.lean", "factory.json", "goals.md", "world.md"],
  requireWrongVersionPerGoal: true,
};

export const WRONG: WrongVersions = {
  wrong: [
    { name: "noDedupe", mistake: "Forgets that the bell has already rung.", implementation: "Wrong.noDedupe", goal: 1, theorem: "Wrong.noDedupe_breaks_goal1" },
    { name: "ringsOnNoise", mistake: "Rings for whatever arrives first.", implementation: "Wrong.ringsOnNoise", goal: 2, theorem: "Wrong.ringsOnNoise_breaks_goal2" },
  ],
};

export const MODEL: ModelFile = {
  state: "Model.State",
  event: "Model.Event",
  machine: "Model.machine",
  bounds: ["The count of rings stops at two."],
  switches: [{ id: "once", kind: "rule", sentence: "The bell rings only while it has not rung yet.", machine: "Model.without_once" }],
  questions: [
    { id: "Q1", sentence: "Can the bell ring twice?", bad: "Model.Q1" },
    { id: "Q2", sentence: "Can the bell ring before the button is pressed?", bad: "Model.Q2" },
  ],
};

export const PROOF_CONTEXT: RequestContext = {
  componentModules: ["Wrong", "Verdict", "Spec", "Proofs", "Impl", "Bridge"],
  frozenModules: ["Spec"],
  docConstants: ["Spec.Goal2", "Spec.Goal1"],
};

export const EVIDENCE_CONTEXT: RequestContext = {
  componentModules: ["Bridge", "Certs.Q1_all", "Certs.Q1_once", "Certs.Q2_all", "Certs.Q2_once", "Impl", "Model", "Proofs", "Spec", "Verdict", "Wrong"],
  frozenModules: ["Spec"],
  docConstants: [],
};

export function ok(id: string, detail = "fine"): Check {
  return { id, ok: true, detail };
}

export function bad(id: string, detail = "broken"): Check {
  return { id, ok: false, detail };
}

/** The ground checks of a run in which nothing but proofs can have failed. */
export const GROUND: readonly Check[] = ["toolchain", "kit", "layout", "manifest", "frozen", "sentences", "scan", "build", "audit", "request", "load", "imports", "closed-world", "replay", "flags", "tables", "kernel", "kernel-independent", "frozen-after"].map((id) => ok(id));
