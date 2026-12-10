// Every factory agent: a command the token rules cannot read is refused. For the main session the
// same command gets no answer from the guard, and Claude Code's own permission prompt decides.
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

export const agentUnreadableCommand: Rule = {
  id: "agent-unreadable-command",
  about: "every factory-* agent: a shell command the guard cannot read is denied (the main session is left to Claude Code's prompt)",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const why = shellView(request, world).unreadable;
    if (why === null) return null;
    return deny(`Send a command the guard can read: ${why}. Write plain commands joined with \`&&\`, with every path written out in full.`);
  },
};
