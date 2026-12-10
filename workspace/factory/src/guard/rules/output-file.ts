// Everyone: an Edit or Write to a component's connect/observed.json or Observed.lean is refused.
// The first is what production's own step did, written by observe.ts; the second is generated from
// it by connect.ts. A table written by hand says something no harness observed (protected-paths.ts
// says why the guard holds these two).
import { deny, protectedReason } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const outputFile: Rule = {
  id: "output-file",
  about: "everyone: Edit and Write to connect/observed.json (written by observe.ts) and Observed.lean (written by connect.ts) of a component are denied",
  decide: (request, world) => {
    if (request.kind !== "write") return null;
    const target = writeTarget(request);
    if (target === null) return null;
    const hit = world.protectedPaths().named(target);
    return hit !== null && hit.kind === "output" ? deny(protectedReason(hit, "a file tool")) : null;
  },
};
