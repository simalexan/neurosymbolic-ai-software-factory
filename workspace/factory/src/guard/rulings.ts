// The three answers a rule can give, and the sentence every refusal of a frozen file ends on.
import { toolOf, type Hit } from "./protected-paths.ts";
import type { Ruling } from "./types.ts";

export function allow(reason: string): Ruling {
  return { decision: "allow", reason };
}

export function ask(reason: string): Ruling {
  return { decision: "ask", reason };
}

export function deny(reason: string): Ruling {
  return { decision: "deny", reason };
}

/**
 * Why a frozen file or a record is not to be changed, and what to do instead. The second sentence
 * names the gate, because the guard is only the seat belt: the hash check is what a verdict rests on.
 */
export function protectedReason(hit: Hit, through: "a file tool" | "the shell"): string {
  const how = through === "the shell" ? " through the shell" : "";
  if (hit.kind === "frozen") {
    return `Do not change \`${hit.shown}\`${how}: it is frozen, and a changed goal goes back to the person. Report the change you need and stop on it; the gate's hash check, not this guard, is what a verdict rests on.`;
  }
  if (hit.kind === "output") {
    return `Do not write \`${hit.shown}\`${how}: only ${toolOf(hit.shown) ?? "its tool"} writes it, from production's observed step. Run that tool, or report what you need and stop on it; the gate and the observed re-run compare the file with what the tool writes.`;
  }
  return `Do not write \`${hit.shown}\`${how}: only freeze.ts, read-back.ts and rows.ts write a component's records, and a changed goal goes back to the person. Report what you need and stop on it; the gate checks the records against the files.`;
}
