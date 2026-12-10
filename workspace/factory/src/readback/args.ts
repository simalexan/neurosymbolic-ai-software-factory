// Command-line plumbing shared by bin/read-back.ts and bin/freeze.ts: splitting arguments, finding
// the component folder, and the shape of what a bin answers.
import { lstatSync } from "node:fs";
import { componentDir, isComponentName } from "../component/workspace.ts";
import type { ExitCode } from "../types.ts";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

export function printed(code: ExitCode, lines: readonly string[]): Outcome {
  return { code, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
}

export function couldNotRun(tool: string, message: string): Outcome {
  return { code: 2, stdout: "", stderr: `${tool}: ${message}\n` };
}

export type Args = { readonly words: readonly string[]; readonly flags: ReadonlySet<string>; readonly options: ReadonlyMap<string, string> };

/**
 * Splits argv into positional words, flags that take no value and options that take one.
 * Null when something starting with a dash is not known, is given twice, or an option has no value.
 */
export function splitArgs(argv: readonly string[], flags: readonly string[], options: readonly string[]): Args | null {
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

/** A goal or finding number as typed: 1 to 999999, no sign, no leading zero. Null otherwise. */
export function positiveNumber(text: string | undefined): number | null {
  return text !== undefined && /^[1-9][0-9]{0,5}$/.test(text) ? Number(text) : null;
}

export type Located = { readonly ok: true; readonly dir: string } | { readonly ok: false; readonly outcome: Outcome };

/** The folder of `component`. A name that is not a component name, or names no folder, is "could not run". */
export function locate(tool: string, component: string, componentsDirOverride: string | undefined): Located {
  if (!isComponentName(component)) return { ok: false, outcome: couldNotRun(tool, `not a component name: ${JSON.stringify(component)}`) };
  const dir = componentDir(component, componentsDirOverride);
  let isFolder = false;
  try {
    isFolder = lstatSync(dir).isDirectory();
  } catch {
    isFolder = false;
  }
  return isFolder ? { ok: true, dir } : { ok: false, outcome: couldNotRun(tool, `no such component: ${component}`) };
}
