// The main session (and any agent that is not the factory's): the production harness is asked,
// `observe.ts` and `make observed-rerun`, so the person confirms. It runs a component's adapter,
// and with it production's own code, with the person's rights; and what it writes is the table the
// connect gate's verdicts are about. Unlike the freeze there is no exception for a folder elsewhere:
// the code runs wherever the folder is.
import { personConfirms } from "../person-confirms.ts";
import { isFactoryAgent } from "../request.ts";
import { MENTIONS_PRODUCTION, runsProduction } from "../shell/runs.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";

export const personConfirmsProduction: Rule = {
  id: "person-confirms-production",
  about: "main session: observe.ts and `make observed-rerun`, which run production's code, are asked, so the person confirms (denied under bypassPermissions)",
  decide: (request, world) => {
    if (isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? runsProduction(commandsOf(view)) : MENTIONS_PRODUCTION.test(view.text);
    if (!runs) return null;
    return personConfirms(
      request,
      "This runs the production harness: the component's adapter and production's own code, with your rights, and it writes or checks connect/observed.json. Confirm only if you, the person, mean to run that code.",
      "Ask the person to run the production harness in a terminal of their own: this session skips permission prompts, so nobody would be asked. It runs production's own code.",
    );
  },
};
