// The main session (and any agent that is not the factory's): `read-back.ts resolve` is asked, so
// the person confirms. A resolution is the person's own choice about a reading that differs from
// their sentence, or about a breaker's finding, and the tool records whatever name it is given.
// Claude running it unasked would be a decision nobody took.
//
// Not asked: a call pointed with `--components-dir` at a folder, given by its full path, that has
// nothing to do with this workspace's components/. That is the kit's own tooling at work on a
// fixture. Factory agents are refused the command altogether (agent-records-nothing).
import { isAbsolute } from "node:path";
import { anyInside, pathForms } from "../path-forms.ts";
import { personConfirms } from "../person-confirms.ts";
import { isFactoryAgent } from "../request.ts";
import type { Word } from "../shell/lex.ts";
import { resolveFolders, resolvesReadBack } from "../shell/runs.ts";
import { commandsOf, shellView } from "../shell/view.ts";
import type { Rule, World } from "../types.ts";

/** In a command the guard cannot read, the tool's name and the subcommand together are enough to ask. */
const MENTIONS_RESOLVE = /read-back\.ts[\s\S]*(?<![A-Za-z0-9_-])resolve(?![A-Za-z0-9_-])/;

/** True when the folder is named in full and neither holds, nor lies in, the workspace's components/. */
export function isElsewhere(folder: Word, world: World): boolean {
  if (folder.dynamic || folder.glob || !isAbsolute(folder.text)) return false;
  const forms = pathForms("/", folder.text);
  const components = pathForms("/", world.components);
  return !anyInside(forms, components) && !anyInside(components, forms);
}

export const personConfirmsResolve: Rule = {
  id: "person-confirms-resolve",
  about: "main session: `read-back.ts resolve` on this workspace's components is asked, so the person confirms (denied under bypassPermissions)",
  decide: (request, world) => {
    if (isFactoryAgent(request.role) || request.kind !== "bash") return null;
    const view = shellView(request, world);
    const runs = view.reading.ok ? resolvesReadBack(commandsOf(view)) : MENTIONS_RESOLVE.test(view.text);
    if (!runs) return null;
    const folders = view.reading.ok ? resolveFolders(commandsOf(view)) : null;
    if (folders !== null && folders.length > 0 && folders.every((folder) => isElsewhere(folder, world))) return null;
    return personConfirms(
      request,
      "This records a decision of the person about a reading or a finding (`read-back.ts resolve`). Confirm only if you, the person, made that choice.",
      "Ask the person to run `read-back.ts resolve` in a terminal of their own: this session skips permission prompts, so nobody would be asked. The choice it records is the person's.",
    );
  },
};
