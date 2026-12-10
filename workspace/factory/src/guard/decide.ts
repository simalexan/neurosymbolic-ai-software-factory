// Runs the ordered rules over one request. The first rule that answers decides.
import { RULES } from "./rules.ts";
import type { GuardRequest, Outcome, Rule, World } from "./types.ts";

/** The deciding rule's answer, or null when no rule has one: the guard then says nothing. */
export function decide(request: GuardRequest, world: World, rules: readonly Rule[] = RULES): Outcome | null {
  for (const rule of rules) {
    const ruling = rule.decide(request, world);
    if (ruling !== null) return { rule: rule.id, decision: ruling.decision, reason: ruling.reason };
  }
  return null;
}
