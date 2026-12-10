// Shared by the evidence tests: the fixture models, throw-away component folders and the
// certificate files printed in the library's README.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseModelFile } from "../../src/component/manifest.ts";
import type { Model } from "../../src/evidence/model.ts";
import type { Exploration } from "../../src/evidence/search.ts";
import type { ModelFile } from "../../src/types.ts";

/** bell: the machine of lean/README.md. order: three rules, three questions. grid: 4,900 states. till: events that carry a value. */
export const FIXTURES = join(import.meta.dirname, "fixtures");
const README = join(import.meta.dirname, "..", "..", "lean", "README.md");

export type FixtureName = "bell" | "order" | "grid" | "till";

export async function withTempDir<T>(body: (dir: string) => T | Promise<T>): Promise<T> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "factory-evidence-")));
  try {
    return await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Puts a fixture model into `<componentsDir>/<component>`: model.json and Model.lean as copies, and a
 * tools/model.ts that hands on the fixture's own. A copy of that file could not find the kit
 * from a temporary folder, and a real component reaches it by a relative path.
 */
export function installFixture(name: FixtureName, componentsDir: string, component: string = name): string {
  const dir = join(componentsDir, component);
  mkdirSync(join(dir, "tools"), { recursive: true });
  cpSync(join(FIXTURES, name, "model.json"), join(dir, "model.json"));
  if (existsSync(join(FIXTURES, name, "Model.lean"))) cpSync(join(FIXTURES, name, "Model.lean"), join(dir, "Model.lean"));
  writeFileSync(join(dir, "tools", "model.ts"), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, name, "tools", "model.ts")).href)};\n`);
  return dir;
}

/** The address a throw-away tools/model.ts imports defineModel from: it sits in a temporary folder, far from the kit. */
export const KIT_MODEL_URL = pathToFileURL(join(import.meta.dirname, "..", "..", "src", "evidence", "model.ts")).href;

/** A model.json with one question, Q1, and the given switch ids. */
export function smallModelJson(switches: readonly string[] = [], bounds: readonly string[] = []): string {
  return JSON.stringify({
    state: "Model.State",
    event: "Model.Event",
    machine: "Model.machine",
    bounds,
    switches: switches.map((id) => ({ id, kind: "rule", sentence: `The rule ${id}.`, machine: `Model.without_${id}` })),
    questions: [{ id: "Q1", sentence: "Can it go wrong?", bad: "Model.Q1" }],
  });
}

/** A component made on the spot: `source` is the text of its tools/model.ts, or null for none. */
export function writeComponent(componentsDir: string, component: string, modelJson: string | null, source: string | null): string {
  const dir = join(componentsDir, component);
  mkdirSync(join(dir, "tools"), { recursive: true });
  if (modelJson !== null) writeFileSync(join(dir, "model.json"), modelJson);
  if (source !== null) writeFileSync(join(dir, "tools", "model.ts"), source);
  return dir;
}

/** The text of a tools/model.ts whose definition is the given object literal. */
export function modelSource(definition: string): string {
  return `import { defineModel } from ${JSON.stringify(KIT_MODEL_URL)};\nexport default defineModel(${definition});\n`;
}

export function fixtureModelFile(name: FixtureName): ModelFile {
  const parsed = parseModelFile(readFileSync(join(FIXTURES, name, "model.json"), "utf8"));
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  return parsed.value;
}

/** The bad-state predicate of a question the model is known to have. */
export function badOf<S, E>(model: Model<S, E>, question: string): (state: S) => boolean {
  const bad = model.bad[question];
  if (bad === undefined) throw new Error(`the model has no question ${question}`);
  return bad;
}

/** The text of a file printed in lean/README.md under `<!-- file: <path> -->`. */
export function readmeFile(path: string): string {
  const readme = readFileSync(README, "utf8");
  const marker = `<!-- file: ${path} -->\n\`\`\`lean\n`;
  const start = readme.indexOf(marker);
  if (start < 0) throw new Error(`the README prints no file ${path}`);
  const end = readme.indexOf("\n```", start + marker.length);
  return `${readme.slice(start + marker.length, end)}\n`;
}

/**
 * A search with a planted bug, for the tests that show who catches it: breadth first like the
 * real one, except that where `skip` says so it does not take the step and records that the
 * event leaves the state where it is.
 */
export function exploreSkipping<S, E>(model: Model<S, E>, off: readonly string[], skip: (state: number, event: number) => boolean): Exploration<S> {
  const removed = new Set(off);
  const index = new Map<string, number>([[model.key(model.init), 0]]);
  const states: S[] = [model.init];
  const succ: number[][] = [];
  const parent: ({ from: number; event: number } | null)[] = [null];
  for (let i = 0; i < states.length; i += 1) {
    const row: number[] = [];
    for (let k = 0; k < model.events.length; k += 1) {
      if (skip(i, k)) {
        row.push(i);
        continue;
      }
      const next = model.step(states[i] as S, model.events[k] as E, removed);
      let j = index.get(model.key(next));
      if (j === undefined) {
        j = states.length;
        index.set(model.key(next), j);
        states.push(next);
        parent.push({ from: i, event: k });
      }
      row.push(j);
    }
    succ.push(row);
  }
  return { states, succ, parent, complete: true };
}
