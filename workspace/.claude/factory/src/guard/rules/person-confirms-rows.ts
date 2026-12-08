// The main session (and any agent that is not the factory's): `rows.ts answer`, `add` and
// `resolve` are asked, so the person confirms. Each records the person's own word about a
// behaviour row: an answer given blind, a row of their own, a choice after a mismatch with Lean,
// or a goal approved without rows. The tool records whatever name it is given; Claude running it
// unasked would be an answer nobody gave, and a goal could clear on it.
//
// Not asked: a call pointed with `--components-dir` at a folder, given by its full path, that has
// nothing to do with this workspace's components/: the kit's own tooling at work on a fixture.
// Factory agents are refused rows.ts altogether (agent-runs-no-rows).
import { personConfirms } from "../person-confirms.ts";
import { isFactoryAgent } from "../request.ts";
import { MENTIONS_ROWS_ANSWER, recordsRowAnswer, rowsAnswerFolders } from "../shell/runs.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import type { Rule } from "../types.ts";
import { isElsewhere } from "./person-confirms-resolve.ts";

export const personConfirmsRows: Rule = {
  id: "person-confirms-rows",
  about: "main session: `rows.ts answer`, `add` and `resolve` on this workspace's components are asked, so the person confirms (denied under bypassPermissions)",
  decide: (request, world) => {
    if (isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? recordsRowAnswer(commandsOf(view)) : MENTIONS_ROWS_ANSWER.test(view.text);
    if (!runs) return null;
    const folders = view.reading.ok ? rowsAnswerFolders(commandsOf(view)) : null;
    if (folders !== null && folders.length > 0 && folders.every((folder) => isElsewhere(folder, world))) return null;
    return personConfirms(
      request,
      "This records your own word about a behaviour row (`rows.ts answer`, `add` or `resolve`): an answer given without seeing Lean's verdict, a row of your own, or a choice. Confirm only if the answer or the choice in the command is yours.",
      "Ask the person to run `rows.ts` in a terminal of their own: this session skips permission prompts, so nobody would be asked. The answers and choices it records are the person's.",
    );
  },
};
