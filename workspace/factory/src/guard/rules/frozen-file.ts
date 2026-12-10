// Everyone: an Edit or Write to a path a component's frozen.sha256 lists is refused. The person
// approved those files; a changed goal goes back to the person.
//
// Exact for the input Claude Code reports: `..`, another letter case, a symlink and a hard link
// to a frozen file all name the frozen file.
import { deny, protectedReason } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const frozenFile: Rule = {
  id: "frozen-file",
  about: "everyone: Edit and Write to a file listed in a component's frozen.sha256 are denied",
  decide: (request, world) => {
    if (request.kind !== "write") return null;
    const target = writeTarget(request);
    if (target === null) return null;
    const hit = world.protectedPaths().named(target);
    return hit !== null && hit.kind === "frozen" ? deny(protectedReason(hit, "a file tool")) : null;
  },
};
