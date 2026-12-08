// Every factory agent: an Edit or Write under `.claude/`, anywhere else in the workspace outside
// `components/`, or in the reader's bundle folder is refused. kit-ground.ts says why each.
import { groundOf } from "../kit-ground.ts";
import { isFactoryAgent } from "../request.ts";
import { deny } from "../rulings.ts";
import { writeTarget } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const agentKitFiles: Rule = {
  id: "agent-kit-files",
  about: "every factory-* agent: Edit and Write under .claude/, in the workspace outside components/, or under <transient>/readback/ are denied",
  decide: (request, world) => {
    if (!isFactoryAgent(request.role) || request.kind !== "write") return null;
    const target = writeTarget(request);
    if (target === null) return null;
    const ground = groundOf(target, world);
    return ground === null ? null : deny(ground.reason("a file tool"));
  },
};
