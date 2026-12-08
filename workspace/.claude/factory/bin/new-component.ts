// Starts a component: makes components/<name>/ with the two files the person owns, goals.md and
// world.md, both empty, so that /goals can begin at once. It creates nothing else: every other
// file is a writer's or a tool's to produce at its own step, after the shapes under
// templates/component/. Until then check-spec and the gates refuse the folder and say what is
// missing, which is the right answer for a component nobody has specified yet.
// Usage: node .claude/factory/bin/new-component.ts <name> [--components-dir <dir>]
// Prints `ok created <name>/<file> ...` per file, then `NEW <name>: ...` with who acts next, or
// `REFUSED <name>: ...`.
// Exit: 0 created; 1 refused, because something is at components/<name> already (nothing is
//       changed); 2 usage, not a component name, or the folder could not be made.
import { lstatSync, mkdirSync } from "node:fs";
import { componentsDir, isComponentName } from "../src/component/workspace.ts";
import { createComponent, STARTER_FILES } from "../src/scaffold/starter.ts";
import { TEMPLATE_DIR_SHOWN, TEMPLATE_README } from "../src/scaffold/templates.ts";
import type { ExitCode } from "../src/types.ts";

export const USAGE = "usage: new-component.ts <name> [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

export type NewArgs = { readonly name: string; readonly componentsDir: string | undefined };

/** The parsed arguments, or null on anything unexpected: an unknown option, an option given twice, a missing value, a second word. */
export function parseArgs(argv: readonly string[]): NewArgs | null {
  let name: string | undefined;
  let dir: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || value === "" || dir !== undefined) return null;
      dir = value;
      i += 1;
    } else if (arg.startsWith("-") || name !== undefined) {
      return null;
    } else {
      name = arg;
    }
  }
  return name === undefined ? null : { name, componentsDir: dir };
}

function isFolder(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** What the person and the writer do next, in the order of the factory's steps. */
export function nextSteps(name: string): string {
  return [
    `NEW ${name}: the folder holds the person's two files, empty, and nothing else.`,
    `Next: the person writes the goals and the outside world (/goals ${name}), then a writer translates them (/spec ${name}).`,
    `Until Spec.lean and factory.json are written, check-spec and the gates refuse the folder and name what is missing.`,
    `The shape of every file a writer produces: ${TEMPLATE_DIR_SHOWN}/${TEMPLATE_README}`,
  ].join(" ");
}

export function run(argv: readonly string[]): Outcome {
  const args = parseArgs(argv);
  if (args === null) return { code: 2, stdout: "", stderr: USAGE };
  const { name } = args;
  if (!isComponentName(name)) {
    return { code: 2, stdout: "", stderr: `new-component: not a component name: ${JSON.stringify(name)} (lowercase letters and digits, in groups joined by single dashes, at most 64 characters)\n` };
  }
  const components = componentsDir(args.componentsDir);
  if (!isFolder(components)) {
    // A folder named on the command line must be there: a mistyped path would otherwise be made. The workspace's own is made when missing.
    if (args.componentsDir !== undefined) return { code: 2, stdout: "", stderr: "new-component: the folder given to --components-dir does not exist\n" };
    try {
      mkdirSync(components);
    } catch {
      return { code: 2, stdout: "", stderr: "new-component: the components folder of the workspace is missing and could not be made\n" };
    }
  }

  const created = createComponent(components, name);
  if (!created.ok) {
    if (created.code === 1) return { code: 1, stdout: `REFUSED ${name}: ${created.problem}; next: the person picks another name, or goes on with the component that is there\n`, stderr: "" };
    return { code: 2, stdout: "", stderr: `new-component: ${created.problem}\n` };
  }
  const lines = STARTER_FILES.filter((file) => created.files.includes(file.path)).map((file) => `ok created ${name}/${file.path}, empty: ${file.holds}`);
  lines.push(nextSteps(name));
  return { code: 0, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
