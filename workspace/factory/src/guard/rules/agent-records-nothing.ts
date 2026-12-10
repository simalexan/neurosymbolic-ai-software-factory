// Every factory agent: recording a reading, a resolution or a breaker finding with read-back.ts,
// or saving a reader's answer as the reading files a record reads, is refused. readback.json is
// what clears a freeze; the main session fills it in with the person.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import { recordsReadBack } from "../shell/runs.ts";
import type { Rule } from "../types.ts";

export const agentRecordsNothing: Rule = {
  id: "agent-records-nothing",
  about: "every factory-* agent: `read-back.ts record`, `resolve`, `breaker` and `save` are denied",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    if (!recordsReadBack(commandsOf(shellView(request, world)))) return null;
    return deny("Do not save or record a reading, a resolution or a finding: the main session does that with the person. Give it in your answer.");
  },
};
