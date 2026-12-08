// Whether a call runs in the workspace root. `make` reads the makefile of the folder it runs in,
// and a tool named by a relative path is the file that path names from there: an allowance for a
// goal or a tool means the workspace's own only when the call starts in the workspace root.
import { fold, pathForms } from "./path-forms.ts";
import type { GuardRequest, World } from "./types.ts";

/** True when the call names its working directory and every form of it is the workspace root. */
export function runsAtWorkspaceRoot(request: GuardRequest, world: World): boolean {
  if (request.cwd === null) return false;
  const workspace = pathForms("/", world.workspace);
  return pathForms("/", request.cwd).every((form) => workspace.some((root) => fold(root) === fold(form)));
}
