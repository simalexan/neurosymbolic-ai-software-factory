// factory-breaker: Edit and Write only inside <transient>/breaker/. The breaker names a break; it
// repairs nothing, so nothing it writes belongs in a component.
import { everyInside, pathForms } from "../path-forms.ts";
import { allow, deny } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const breakerWritesScratch: Rule = {
  id: "breaker-writes-scratch",
  about: "factory-breaker: Edit and Write are allowed inside <transient>/breaker/ and denied everywhere else",
  decide: (request, world) => {
    if (request.role !== "factory-breaker" || request.kind !== "write") return null;
    const target = writeTarget(request);
    if (target !== null && everyInside(target, pathForms("/", world.breaker))) return allow("The breaker writes in its scratch folder.");
    return deny(`Write only inside \`${world.breaker}/\`, by full path. Name the break in your answer; the writer repairs the Lean.`);
  },
};
