// Where the workspace and its components are. Found from this file's own place, never from the
// caller's working directory, so a tool gives the same answer wherever it is started.
import { lstatSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { compareCodeUnits } from "../util/paths.ts";

const COMPONENT_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_COMPONENT_NAME_LENGTH = 64;

/**
 * Lowercase letters and digits, in groups joined by single dashes. A name is also a folder name,
 * a command-line argument and part of a Lake package name, so it may not start with a dash (it
 * would read as an option) and holds nothing a shell, a path or a TOML string treats specially.
 */
export function isComponentName(name: string): boolean {
  return name.length <= MAX_COMPONENT_NAME_LENGTH && COMPONENT_NAME.test(name);
}

/** The folder that holds components/ and .claude/. This file is <root>/.claude/factory/src/component/workspace.ts. */
export function workspaceRoot(): string {
  return resolve(import.meta.dirname, "..", "..", "..", "..");
}

export function componentsDir(override?: string): string {
  return override === undefined ? join(workspaceRoot(), "components") : resolve(override);
}

/** Throws on a name that is not a component name: joining it could leave the components folder. */
export function componentDir(name: string, componentsDirOverride?: string): string {
  if (!isComponentName(name)) throw new TypeError("not a component name (lowercase letters, digits and single dashes)");
  return join(componentsDir(componentsDirOverride), name);
}

/**
 * The component folders, sorted. Anything else in components/ that is not a dot-entry is a problem
 * rather than skipped, so a folder cannot drop out of "every component" by having an odd name.
 */
export function listComponentNames(componentsDirOverride?: string): { names: string[]; problems: string[] } {
  const root = componentsDir(componentsDirOverride);
  const names: string[] = [];
  const problems: string[] = [];
  let entries: string[];
  try {
    if (!lstatSync(root).isDirectory()) return { names, problems: ["the components folder is not a folder"] };
    entries = readdirSync(root).sort(compareCodeUnits);
  } catch {
    return { names, problems: ["the components folder cannot be read"] };
  }
  for (const entry of entries) {
    if (entry.startsWith(".")) continue;
    let isFolder = false;
    try {
      isFolder = lstatSync(join(root, entry)).isDirectory();
    } catch {
      isFolder = false;
    }
    if (!isFolder) problems.push(`components/${entry} is not a folder`);
    else if (!isComponentName(entry)) problems.push(`components/${entry} is not a component name`);
    else names.push(entry);
  }
  return { names, problems };
}
