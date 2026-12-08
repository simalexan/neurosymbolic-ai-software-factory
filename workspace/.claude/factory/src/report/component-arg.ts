// Turns the <component> argument of a bin into its folder, the same way for every bin of this
// part: a name that is not a component name, or names no folder, is "could not run" (exit 2),
// never a pass and never a fail.
import { lstatSync } from "node:fs";
import { componentDir, isComponentName } from "../component/workspace.ts";

export type Located = { ok: true; dir: string } | { ok: false; stderr: string };

export function locateComponent(tool: string, component: string, componentsDirOverride: string | undefined): Located {
  if (!isComponentName(component)) return { ok: false, stderr: `${tool}: not a component name: ${JSON.stringify(component)}\n` };
  const dir = componentDir(component, componentsDirOverride);
  let isFolder = false;
  try {
    isFolder = lstatSync(dir).isDirectory();
  } catch {
    isFolder = false;
  }
  return isFolder ? { ok: true, dir } : { ok: false, stderr: `${tool}: no such component: ${component}\n` };
}

/**
 * Splits argv into positional words, flags that take no value and options that take one.
 * Null when a flag or option is not known, is given twice, or an option has no value.
 */
export function splitArgs(argv: readonly string[], flags: readonly string[], options: readonly string[]): { words: string[]; flags: Set<string>; options: Map<string, string> } | null {
  const words: string[] = [];
  const seenFlags = new Set<string>();
  const seenOptions = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (flags.includes(arg)) {
      if (seenFlags.has(arg)) return null;
      seenFlags.add(arg);
    } else if (options.includes(arg)) {
      const value = argv[i + 1];
      if (value === undefined || seenOptions.has(arg)) return null;
      seenOptions.set(arg, value);
      i += 1;
    } else if (arg.startsWith("-")) {
      return null;
    } else {
      words.push(arg);
    }
  }
  return { words, flags: seenFlags, options: seenOptions };
}
