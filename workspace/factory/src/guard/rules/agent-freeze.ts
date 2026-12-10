// Every factory agent: `make freeze`, freeze.ts and `make kit-freeze` are refused. The freeze is
// the person's approval of the goals, and kit-freeze records the kit the gate will trust; an
// agent that could run either would be approving its own work.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import { freezeRun } from "../shell/runs.ts";
import type { Rule } from "../types.ts";

/** In a command the guard cannot read, the word itself is enough to refuse an agent. */
export const MENTIONS_FREEZE = /(?<![A-Za-z0-9_-])freeze(?:\.ts)?(?![A-Za-z0-9_.-])/;

export const agentFreeze: Rule = {
  id: "agent-freeze",
  about: "every factory-* agent: `make freeze`, freeze.ts and `make kit-freeze` are denied",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const run = view.reading.ok ? freezeRun(commandsOf(view)) : MENTIONS_FREEZE.test(view.text) ? "freeze" : null;
    if (run === "freeze") return deny("Do not run the freeze: approving the goals is the person's step. Report in your answer that the goals are ready for `/freeze`.");
    if (run === "kit-freeze") return deny("Do not run `make kit-freeze`: recording a changed kit is the person's step. Report in your answer what changed in the kit.");
    return null;
  },
};
