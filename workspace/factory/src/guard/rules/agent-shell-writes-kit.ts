// Every factory agent: a shell command that writes under `.claude/`, anywhere else in the
// workspace outside `components/`, or in the reader's bundle folder is refused. Best effort, like
// every rule that reads a command's text.
import { groundForms, groundOf, groundUnder } from "../kit-ground.ts";
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { coversPath } from "../shell/resolve-targets.ts";
import { shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

export const agentShellWritesKit: Rule = {
  id: "agent-shell-writes-kit",
  about: "every factory-* agent: a shell command that writes under .claude/, in the workspace outside components/, or under <transient>/readback/ is denied",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const known = groundForms(world);
    for (const target of shellView(request, world).writes.targets) {
      // A command that names no path is the frozen rule's business, not this one's.
      if (!target.explicit) continue;
      // For a pattern, `forms` is the folder the pattern is read in: what it matches lies inside.
      const ground = groundOf(target.forms, world, known) ?? groundUnder((forms) => coversPath(target, forms), world, known);
      if (ground !== null) return deny(ground.reason("the shell"));
    }
    return null;
  },
};
