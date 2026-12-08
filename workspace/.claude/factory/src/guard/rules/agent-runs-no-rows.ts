// Every factory agent: rows.ts is refused, every subcommand. The rows are between the person and
// the main session: `answer`, `add` and `resolve` record the person's word, and `generate` and
// `check` write rows.json, a record. An agent that answered a row would be clearing its own goal.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { MENTIONS_ROWS, runsRows } from "../shell/runs.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

export const agentRunsNoRows: Rule = {
  id: "agent-runs-no-rows",
  about: "every factory-* agent: rows.ts is denied, every subcommand",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? runsRows(commandsOf(view)) : MENTIONS_ROWS.test(view.text);
    if (!runs) return null;
    return deny("Do not run rows.ts: the behaviour rows are asked, answered and checked by the main session with the person. Say in your answer what the rows need from you.");
  },
};
