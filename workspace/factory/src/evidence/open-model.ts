// What both search tools do first: find the component, load its model, and say clearly why not.
import { lstatSync } from "node:fs";
import { componentDir, isComponentName } from "../component/workspace.ts";
import type { ExitCode } from "../types.ts";
import { loadModel, type LoadedModel } from "./load-model.ts";

export type Outcome = { readonly code: ExitCode; readonly stdout: string; readonly stderr: string };

export type Opened = { readonly ok: true; readonly dir: string; readonly loaded: LoadedModel } | { readonly ok: false; readonly outcome: Outcome };

function stop(code: ExitCode, stdout: string, stderr: string): Opened {
  return { ok: false, outcome: { code, stdout, stderr } };
}

/**
 * `tool` is the name the messages start with ("ask" or "evidence"). Exit code 2 when there is
 * nothing to run on (no such component, or a component without a model); 1 when the component
 * has a model and it is broken, with one `FAIL model` line per problem.
 */
export async function openModel(tool: string, component: string, componentsDirOverride: string | undefined): Promise<Opened> {
  if (!isComponentName(component)) return stop(2, "", `${tool}: not a component name: ${JSON.stringify(component)}\n`);
  const dir = componentDir(component, componentsDirOverride);
  let isFolder = false;
  try {
    isFolder = lstatSync(dir).isDirectory();
  } catch {
    isFolder = false;
  }
  if (!isFolder) return stop(2, "", `${tool}: no such component: ${component}\n`);

  const loaded = await loadModel(dir);
  if (loaded.kind === "no-model") return stop(2, "", `${tool}: ${component} has no model.json, so there is nothing to ask. A model is model.json, Model.lean and tools/model.ts.\n`);
  if (loaded.kind === "problems") return stop(1, loaded.problems.map((problem) => `FAIL model ${problem}\n`).join(""), "");
  return { ok: true, dir, loaded: loaded.value };
}

/** The value of --max-states: a whole number from 1 up, written in digits. */
export function parseMaxStates(text: string): number | null {
  if (!/^[0-9]+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}
