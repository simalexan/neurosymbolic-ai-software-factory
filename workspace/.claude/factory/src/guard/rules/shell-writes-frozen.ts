// A shell command that writes to a frozen file, a record or a file of the observed step that one tool
// writes (connect/observed.json, Observed.lean): a redirection, `sed -i`, `tee`, `mv`,
// `cp`, `rm`, `git checkout`, `git restore` and their relatives (shell/write-targets.ts has the list).
// Denied for every factory agent. For the main session it is asked when the command names the
// path, so the person confirms: a changed goal goes back to the person.
//
// Best effort. The guard reads the command's text; a script the command starts writes unseen.
import { toolOf, type Hit, type ProtectedPaths } from "../protected-paths.ts";
import { isFactoryAgent } from "../request.ts";
import { personConfirms } from "../person-confirms.ts";
import { deny, protectedReason } from "../rulings.ts";
import { coversPath, type ResolvedTarget } from "../shell/resolve-targets.ts";
import { shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

function hitOf(target: ResolvedTarget, paths: ProtectedPaths): Hit | null {
  const exact = target.pattern === null ? paths.named(target.forms) : null;
  if (exact !== null) return exact;
  const file = paths.files.find((candidate) => candidate.exists && coversPath(target, candidate.forms));
  return file === undefined ? null : { kind: file.kind, shown: file.shown };
}

export const shellWritesFrozen: Rule = {
  id: "shell-writes-frozen",
  about: "factory-* agents: a shell command that writes to a frozen file, a record or a tool's observed-step output is denied; main session: asked",
  decide: (request, world) => {
    if (request.kind !== "bash") return null;
    const agent = isFactoryAgent(request.role);
    const paths = world.protectedPaths();
    for (const target of shellView(request, world).writes.targets) {
      // Only an agent is stopped by a command that names no path: for the person's own session
      // every `git checkout` would otherwise raise a question.
      if (!target.explicit && !agent) continue;
      const hit = hitOf(target, paths);
      if (hit === null) continue;
      if (!target.explicit) {
        return deny(`Leave the working tree to the person: \`${target.by}\` can rewrite \`${hit.shown}\`, and a changed goal goes back to the person. Report what you need in your answer.`);
      }
      const refusal = protectedReason(hit, "the shell");
      if (agent) return deny(refusal);
      if (hit.kind === "output") {
        return personConfirms(request, `This command can change \`${hit.shown}\`, which only ${toolOf(hit.shown) ?? "its tool"} writes, from production's observed step. Confirm only if you, the person, mean to replace what the tool wrote.`, refusal);
      }
      const what = hit.kind === "frozen" ? "which is frozen" : "a record that only freeze.ts, read-back.ts and rows.ts write";
      return personConfirms(request, `This command can change \`${hit.shown}\`, ${what}. A changed goal goes back to the person: confirm only if that is you.`, refusal);
    }
    return null;
  },
};
