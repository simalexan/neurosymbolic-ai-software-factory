// Everyone: an Edit or Write to a component's frozen.sha256, approval.json, readback.json or rows.json
// is refused, frozen or not. Those are records: freeze.ts, read-back.ts and rows.ts write them, and a record
// written by hand says something nobody checked. The same holds for the two tools' own working
// files in a component folder, the lock and the drafts (protected-paths.ts says what they are).
import { deny, protectedReason } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const recordFile: Rule = {
  id: "record-file",
  about: "everyone: Edit and Write to frozen.sha256, approval.json, readback.json or rows.json under components/, and to the lock and draft files of the tools that write them, are denied",
  decide: (request, world) => {
    if (request.kind !== "write") return null;
    const target = writeTarget(request);
    if (target === null) return null;
    const hit = world.protectedPaths().named(target);
    return hit !== null && hit.kind === "record" ? deny(protectedReason(hit, "a file tool")) : null;
  },
};
