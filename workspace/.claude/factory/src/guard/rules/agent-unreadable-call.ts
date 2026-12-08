// Every factory agent: an Edit or Write whose input names no file is refused. The path rules above
// could not look at it, and what the guard cannot read it does not let an agent do.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const agentUnreadableCall: Rule = {
  id: "agent-unreadable-call",
  about: "every factory-* agent: an Edit or Write that names no file the guard can read is denied",
  decide: (request) => {
    if (!isFactoryAgent(request.role) || request.kind !== "write" || writeTarget(request) !== null) return null;
    return deny("Send this call again with the full path of the file. The guard refuses a call it cannot read.");
  },
};
