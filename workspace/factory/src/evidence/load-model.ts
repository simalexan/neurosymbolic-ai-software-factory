// Loads a component's model for the search tools: model.json through the strict reader, then
// tools/model.ts, whose default export has to be a model definition with the same switch ids and
// the same question ids. Loading runs the component's own TypeScript, in this process.
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readModelFile } from "../component/manifest.ts";
import type { ModelFile } from "../types.ts";
import { oneLine } from "./claim.ts";
import { defineModel, type Model } from "./model.ts";

export const MODEL_TOOL = "tools/model.ts";

/** The states and events of a loaded model are whatever the component's code makes them. */
export type LoadedModel = { readonly modelFile: ModelFile; readonly model: Model<unknown, unknown> };

export type Loaded =
  | { readonly kind: "loaded"; readonly value: LoadedModel }
  /** The component has no model.json: a model is optional, so this is not a fault of the component. */
  | { readonly kind: "no-model" }
  | { readonly kind: "problems"; readonly problems: readonly string[] };

/**
 * The problem lines of a ModelError. Told by its shape, not by `instanceof`: a tools/model.ts that
 * reaches model.ts by another path gets another copy of the class.
 */
function modelErrorProblems(error: unknown): string[] | null {
  if (!(error instanceof Error) || error.name !== "ModelError") return null;
  const problems: unknown = (error as { problems?: unknown }).problems;
  return Array.isArray(problems) && problems.every((problem) => typeof problem === "string") ? problems : null;
}

/** What a loader error says, without the folder the component happens to sit in. */
function withoutFolder(message: string, dir: string): string {
  return message.replaceAll(pathToFileURL(dir).href, ".").replaceAll(dir, ".");
}

export async function loadModel(dir: string): Promise<Loaded> {
  const file = readModelFile(dir);
  if (!file.ok) return { kind: "problems", problems: file.problems };
  if (file.value === null) return { kind: "no-model" };

  const path = join(dir, MODEL_TOOL);
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return { kind: "problems", problems: [`${MODEL_TOOL} is a symlink`] };
    if (!stat.isFile()) return { kind: "problems", problems: [`${MODEL_TOOL} is not a regular file`] };
  } catch {
    return { kind: "problems", problems: [`${MODEL_TOOL} is missing: model.json needs the search tool's copy of the machine beside it`] };
  }

  let exported: unknown;
  try {
    const module: unknown = await import(pathToFileURL(path).href);
    exported = (module as { default?: unknown }).default;
  } catch (error) {
    return { kind: "problems", problems: modelErrorProblems(error) ?? [`${MODEL_TOOL} could not be loaded: ${withoutFolder(oneLine(error), dir)}`] };
  }

  try {
    return { kind: "loaded", value: { modelFile: file.value, model: defineModel(exported as Model<unknown, unknown>, file.value) } };
  } catch (error) {
    return { kind: "problems", problems: modelErrorProblems(error) ?? [`${MODEL_TOOL} could not be read as a model: ${oneLine(error)}`] };
  }
}
