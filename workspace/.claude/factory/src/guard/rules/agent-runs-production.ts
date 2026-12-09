// Every factory agent: the production harness is refused, `observe.ts` and `make observed-rerun`.
// It runs a component's adapter, and with it production's own code, in its own process with the
// caller's rights; and what it writes is the table every connect verdict is about. Production code
// is no agent's to run unasked: the person runs the harness, or confirms it in the main session.
//
// Not covered: `make factory-component-gates`, `make factory-final-gate` and `make report` run the
// re-run inside their recipes, and the guard sees the goal, not what its recipe runs (see
// GUARD.md). Of the factory agents only the gate agent is allowed one of them, and only
// `make factory-component-gates` (gate-runs-gate-goals); no rule allows any of the three to
// another agent.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { MENTIONS_PRODUCTION, runsProduction } from "../shell/runs.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

export const agentRunsProduction: Rule = {
  id: "agent-runs-production",
  about: "every factory-* agent: observe.ts and `make observed-rerun`, which run production's code, are denied",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? runsProduction(commandsOf(view)) : MENTIONS_PRODUCTION.test(view.text);
    if (!runs) return null;
    return deny("Do not run the production harness: it runs production's own code, which is the person's to run. Report in your answer that the observed step needs `node .claude/factory/bin/observe.ts <component>` run by the person.");
  },
};
