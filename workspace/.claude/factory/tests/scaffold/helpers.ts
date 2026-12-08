// Shared by the scaffold tests and by the Lean-running template test: throw-away workspaces, and
// the templates put together as the component they describe.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { TEMPLATE_DIR, TEMPLATES } from "../../src/scaffold/templates.ts";
import { parseSpec } from "../../src/spec/parse-spec.ts";

/** .claude/factory */
export const KIT = join(import.meta.dirname, "..", "..");
/** The workspace: the folder that holds .claude/ and components/. */
export const WORKSPACE = join(KIT, "..", "..");

/** The name the templates' factory.json gives the placeholder component. */
export const TEMPLATE_COMPONENT = "bell";

export type TempWorkspace = {
  /** A fresh folder that stands for a workspace: it holds components/ and a link to the kit. */
  readonly root: string;
  readonly componentsDir: string;
};

/**
 * A throw-away workspace. Its `.claude` is a link to the real one, because a component's
 * tools/model.ts reaches the kit by the relative path `../../../.claude/factory/...`: from a bare
 * temporary components folder that path leads nowhere.
 */
export function makeTempWorkspace(prefix: string): TempWorkspace {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const componentsDir = join(root, "components");
  mkdirSync(componentsDir);
  symlinkSync(join(WORKSPACE, ".claude"), join(root, ".claude"), "dir");
  return { root, componentsDir };
}

export function removeTempWorkspace(workspace: TempWorkspace): void {
  rmSync(workspace.root, { recursive: true, force: true });
}

export async function withTempWorkspace<T>(prefix: string, body: (workspace: TempWorkspace) => T | Promise<T>): Promise<T> {
  const workspace = makeTempWorkspace(prefix);
  try {
    return await body(workspace);
  } finally {
    removeTempWorkspace(workspace);
  }
}

export function templateText(path: string): string {
  return readFileSync(join(TEMPLATE_DIR, path), "utf8");
}

/**
 * The templates as a component folder: every template under its own name, plus the two files of
 * the person, written from the keyword lines of the template's Spec.lean (a template has no
 * person, and these are the only sentences its goals file can agree with). Returns the folder.
 */
export function assembleTemplates(componentsDir: string): string {
  const dir = join(componentsDir, TEMPLATE_COMPONENT);
  mkdirSync(dir);
  for (const template of TEMPLATES) {
    mkdirSync(dirname(join(dir, template.path)), { recursive: true });
    cpSync(join(TEMPLATE_DIR, template.path), join(dir, template.path));
  }
  const spec = parseSpec(templateText("Spec.lean"));
  if (spec.problems.length > 0) throw new Error(`the template Spec.lean does not follow the comment grammar: ${spec.problems.join("; ")}`);
  writeFileSync(join(dir, "goals.md"), spec.goals.map((goal) => `${goal.number}. ${goal.sentence}\n`).join(""));
  writeFileSync(join(dir, "world.md"), spec.assumptions.map((assumption) => `- ${assumption.sentence}\n`).join(""));
  return dir;
}
