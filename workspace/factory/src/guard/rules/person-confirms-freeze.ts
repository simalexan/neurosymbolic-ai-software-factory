// The main session (and any agent that is not the factory's): `make freeze` and freeze.ts are
// asked, so the person confirms. The freeze is where a person approves the goals; Claude running
// it unasked would be an approval nobody gave.
//
// Not asked: freeze.ts pointed with `--components-dir` at a folder, given by its full path, that
// has nothing to do with this workspace's components/. That is the kit's own tooling at work on a
// fixture, and no goal of a component here is approved by it.
import { isAbsolute } from "node:path";
import { anyInside, pathForms } from "../path-forms.ts";
import { isFactoryAgent } from "../request.ts";
import { personConfirms } from "../person-confirms.ts";
import type { Word } from "../shell/lex.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import { freezeFolders, freezeRun } from "../shell/runs.ts";
import type { Rule, World } from "../types.ts";
import { MENTIONS_FREEZE } from "./agent-freeze.ts";

/** True when the folder is named in full and neither holds, nor lies in, the workspace's components/. */
function isElsewhere(folder: Word, world: World): boolean {
  if (folder.dynamic || folder.glob || !isAbsolute(folder.text)) return false;
  const forms = pathForms("/", folder.text);
  const components = pathForms("/", world.components);
  return !anyInside(forms, components) && !anyInside(components, forms);
}

export const personConfirmsFreeze: Rule = {
  id: "person-confirms-freeze",
  about: "main session: `make freeze` and freeze.ts on this workspace's components are asked, so the person confirms (denied under bypassPermissions)",
  decide: (request, world) => {
    if (isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? freezeRun(commandsOf(view)) === "freeze" : MENTIONS_FREEZE.test(view.text);
    if (!runs) return null;
    const folders = view.reading.ok ? freezeFolders(commandsOf(view)) : null;
    if (folders !== null && folders.length > 0 && folders.every((folder) => isElsewhere(folder, world))) return null;
    return personConfirms(
      request,
      "This freezes the goals of a component, which approves them, or thaws them, which opens them to change. Confirm a freeze only if you, the person, approve the statements as they stand; confirm a thaw only if you mean to change a goal.",
      "Ask the person to run the freeze in a terminal of their own: this session skips permission prompts, so nobody would be asked. The freeze is the person's approval of the goals.",
    );
  },
};
