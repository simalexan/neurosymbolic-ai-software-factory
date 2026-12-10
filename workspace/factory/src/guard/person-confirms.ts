// "Ask" means the person is shown the call and says yes or no. Under bypassPermissions Claude Code
// skips permission prompts, and whether a hook's "ask" still reaches the person there is not
// documented. A step that needs the person is refused in that mode instead of being asked.
import { ask, deny } from "./rulings.ts";
import type { GuardRequest, Ruling } from "./types.ts";

const SKIPS_PROMPTS = "bypassPermissions";

export function personConfirms(request: GuardRequest, question: string, refusal: string): Ruling {
  return request.mode === SKIPS_PROMPTS ? deny(refusal) : ask(question);
}
