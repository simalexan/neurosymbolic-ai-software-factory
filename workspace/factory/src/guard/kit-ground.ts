// The ground no factory agent writes on.
//
// 1. The workspace outside `components/`: the makefile the gate goals are run through, the
//    tooling under `factory/` (this guard among it), and everything under `.claude/` (the
//    settings, the agents, the commands).
//    An agent that could write there could make a gate goal print a verdict of its own.
// 2. The folder of the reader bundles, which only read-back.ts fills. An agent that could write
//    there could hand the reader the person's wording.
// 3. Any folder named `.claude` elsewhere, such as the one in the home folder that holds the
//    user's own settings and hooks.
//
// A factory agent's own files are inside `components/` and in the transient directory. The
// transient directory stays the agents' own when it is set to a folder inside the workspace.
import { anyInside, hasSegment, pathForms } from "./path-forms.ts";
import type { World } from "./types.ts";

export type Ground = { readonly name: "workspace" | "readback" | "claude"; readonly reason: (through: "a file tool" | "the shell") => string };

function how(through: "a file tool" | "the shell"): string {
  return through === "the shell" ? " through the shell" : "";
}

function workspaceGround(world: World): Ground {
  return {
    name: "workspace",
    reason: (through) =>
      `Write nothing in the workspace outside \`components/\`${how(through)}: the makefile, the settings and the tooling under \`factory/\` are not yours to change. Put scratch files under \`${world.transient}/\` and report anything else you need changed.`,
  };
}

function readbackGround(world: World): Ground {
  return {
    name: "readback",
    reason: (through) => `Write nothing under \`${world.readback}/\`${how(through)}: only read-back.ts writes the reader's bundle. Report what you need in your answer.`,
  };
}

function claudeGround(): Ground {
  return {
    name: "claude",
    reason: (through) => `Write nothing under a \`.claude/\` folder${how(through)}: the settings and hooks of Claude Code are not yours to change. Report what you need changed in your answer.`,
  };
}

export type GroundForms = {
  readonly workspace: readonly string[];
  readonly components: readonly string[];
  readonly transient: readonly string[];
  readonly readback: readonly string[];
};

export function groundForms(world: World): GroundForms {
  return {
    workspace: pathForms("/", world.workspace),
    components: pathForms("/", world.components),
    transient: pathForms("/", world.transient),
    readback: pathForms("/", world.readback),
  };
}

/**
 * The ground these forms of one path lie on, if any. One form on the ground is enough: a link
 * inside `components/` that points at the makefile is the makefile.
 */
export function groundOf(forms: readonly string[], world: World, known: GroundForms = groundForms(world)): Ground | null {
  const own = (form: string): boolean => anyInside([form], known.components) || anyInside([form], known.transient);
  if (forms.some((form) => anyInside([form], known.workspace) && !own(form))) return workspaceGround(world);
  if (anyInside(forms, known.readback)) return readbackGround(world);
  if (forms.some((form) => hasSegment(form, ".claude"))) return claudeGround();
  return null;
}

/** The ground that lies inside the folder these forms name: what `rm -rf` on that folder would take with it. */
export function groundUnder(covers: (forms: readonly string[]) => boolean, world: World, known: GroundForms = groundForms(world)): Ground | null {
  if (covers(known.workspace)) return workspaceGround(world);
  if (covers(known.readback)) return readbackGround(world);
  return null;
}
