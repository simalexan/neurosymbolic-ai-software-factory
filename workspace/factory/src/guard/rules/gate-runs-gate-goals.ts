// factory-gate: the only commands are the four gate goals, letter for letter, run from the
// workspace root: the three gates of one component, and `make factory-component-gates`, the
// gates of every frozen component. The whole command is matched, so a pipe, a second command,
// another variable or a makefile of the agent's choosing cannot ride along.
//
// `make factory-final-gate` is not one of them. It took 8 to 10 minutes on the arm64 Mac, and an
// agent's Bash command stops at ten: CI and the person run it, never an agent.
import { isComponentName } from "../../component/workspace.ts";
import { allow, deny } from "../rulings.ts";
import type { Rule } from "../types.ts";
import { runsAtWorkspaceRoot } from "../workspace-root.ts";

const COMPONENT_GOALS = new Set(["factory-proof-gate", "factory-evidence-gate", "factory-connect-gate"]);
const EVERY_COMPONENT_GOAL = "factory-component-gates";
const PLAIN_WORD = /^[A-Za-z0-9=_-]+$/;

/** True for `make factory-component-gates` and for a component gate with one COMPONENT= and at most one PARANOID=1. */
export function isGateGoal(command: string): boolean {
  const words = command.trim().split(/[ \t]+/);
  if (words.some((word) => !PLAIN_WORD.test(word)) || words[0] !== "make") return false;
  const goal = words[1] ?? "";
  const rest = words.slice(2);
  if (goal === EVERY_COMPONENT_GOAL) return rest.length === 0;
  if (!COMPONENT_GOALS.has(goal)) return false;
  const components = rest.filter((word) => word.startsWith("COMPONENT="));
  const paranoid = rest.filter((word) => word === "PARANOID=1");
  return components.length === 1 && isComponentName((components[0] ?? "").slice("COMPONENT=".length)) && paranoid.length <= 1 && components.length + paranoid.length === rest.length;
}

export const gateRunsGateGoals: Rule = {
  id: "gate-runs-gate-goals",
  about: "factory-gate: Bash is allowed for the four gate goals run from the workspace root and denied for everything else, the final gate included",
  decide: (request, world) => {
    if (request.role !== "factory-gate" || request.kind !== "bash") return null;
    const command = request.input["command"];
    // `make` reads the makefile of the folder it runs in: only the workspace's own may answer.
    if (typeof command === "string" && isGateGoal(command) && runsAtWorkspaceRoot(request, world)) return allow("The gate agent runs its gate goal.");
    return deny(
      "Run exactly the goal of your prompt, from the workspace root: `make factory-proof-gate COMPONENT=<name>`, `make factory-evidence-gate COMPONENT=<name>`, `make factory-connect-gate COMPONENT=<name>` (each may add `PARANOID=1`) or `make factory-component-gates`; the final gate is for CI and the person. Add nothing to it: no pipe, no redirection, no second command.",
    );
  },
};
