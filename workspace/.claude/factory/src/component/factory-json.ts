// The strict reader of factory.json.
// Strict means: every key known, every value of the right type and form, and nothing left to a
// default. A manifest is frozen and approved by a person who does not read Lean, so anything the
// reader would have to guess is a problem instead.
import { basename, join, resolve } from "node:path";
import type { Manifest, ManifestGoal, StatementAndTheorem } from "../types.ts";
import { mayBeFrozen } from "./closed-world.ts";
import { arrayField, booleanField, inside, leanNameField, objectWithKeys, reportRepeats, shown, stringField, type Where } from "./json-fields.ts";
import { readTextFile } from "./read-text.ts";
import { fail, ok, type Result } from "./result.ts";
import { isSafeRelativePath } from "./safe-path.ts";
import { parseStrictJson, type JsonObject, type JsonValue } from "./strict-json.ts";
import { isComponentName } from "./workspace.ts";

export const MANIFEST_FILE = "factory.json";

/** What every frozen list must hold: the goals in words, the outside world in words, the manifest, the goals in Lean. */
export const REQUIRED_FROZEN: readonly string[] = ["Spec.lean", "factory.json", "goals.md", "world.md"];

const MANIFEST_KEYS = ["factory", "component", "implementationType", "implementation", "goals", "top", "bridge", "frozen", "requireWrongVersionPerGoal"];
const PAIR_KEYS = ["statement", "theorem"];
const GOAL_KEYS = ["id", "statement", "theorem"];

function pair(value: JsonValue | undefined, what: string, where: Where, problems: string[]): StatementAndTheorem | null {
  const object = objectWithKeys(value, what, where, PAIR_KEYS, problems);
  if (object === null) return null;
  const statement = leanNameField(object, "statement", where, problems);
  const theorem = leanNameField(object, "theorem", where, problems);
  return statement === null || theorem === null ? null : { statement, theorem };
}

function goals(top: JsonObject, where: Where, problems: string[]): ManifestGoal[] | null {
  const list = arrayField(top, "goals", where, problems);
  if (list === null) return null;
  // A gate over no goals would be green and say nothing.
  if (list.length === 0) problems.push(`${where.file}: goals must list at least one goal`);
  const out: ManifestGoal[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `goals[${index}]`);
    const object = objectWithKeys(entry, `goals[${index}]`, here, GOAL_KEYS, problems);
    if (object === null) return;
    const id = object["id"];
    if (Object.hasOwn(object, "id") && id !== index + 1) problems.push(`${where.file}: goals[${index}].id must be ${index + 1} (goal ids run 1, 2, 3 in order), found ${shown(id)}`);
    const statement = leanNameField(object, "statement", here, problems);
    const theorem = leanNameField(object, "theorem", here, problems);
    if (id === index + 1 && statement !== null && theorem !== null) out.push({ id: index + 1, statement, theorem });
  });
  return out.length === list.length ? out : null;
}

function frozenList(top: JsonObject, where: Where, problems: string[]): string[] | null {
  const list = arrayField(top, "frozen", where, problems);
  if (list === null) return null;
  const out: string[] = [];
  list.forEach((entry, index) => {
    if (typeof entry !== "string") problems.push(`${where.file}: frozen[${index}] must be a string, found ${shown(entry)}`);
    else if (!isSafeRelativePath(entry)) problems.push(`${where.file}: frozen[${index}] is not a plain relative path, found ${shown(entry)}`);
    else if (!mayBeFrozen(entry)) problems.push(`${where.file}: frozen[${index}] names ${shown(entry)}, which is not a file a component can freeze`);
    else out.push(entry);
  });
  reportRepeats(where.file, "a frozen path", out.map((path, index) => [`frozen[${index}]`, path] as const), problems, (path) => path.toLowerCase());
  for (const required of REQUIRED_FROZEN) {
    if (!out.includes(required)) problems.push(`${where.file}: frozen must list ${required}`);
  }
  return out.length === list.length ? out : null;
}

/**
 * The manifest in `text`. `folder` is the name of the folder the file was read from, or null to
 * skip that comparison (only tests and tools that hold the text without a folder pass null).
 */
export function parseManifest(text: string, folder: string | null): Result<Manifest> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${MANIFEST_FILE} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file: MANIFEST_FILE, path: "" };
  const top = objectWithKeys(json.value, "the file", where, MANIFEST_KEYS, problems);
  if (top === null) return fail(problems);

  if (Object.hasOwn(top, "factory") && top["factory"] !== 1) problems.push(`${MANIFEST_FILE}: factory must be 1, found ${shown(top["factory"])}`);

  const component = stringField(top, "component", where, problems);
  if (component !== null && !isComponentName(component)) {
    problems.push(`${MANIFEST_FILE}: component must be a component name (lowercase letters, digits and single dashes), found ${shown(component)}`);
  } else if (component !== null && folder !== null && component !== folder) {
    problems.push(`${MANIFEST_FILE}: component is ${shown(component)} but the folder is ${shown(folder)}`);
  }

  const implementationType = leanNameField(top, "implementationType", where, problems);
  const implementation = leanNameField(top, "implementation", where, problems);
  const goalList = goals(top, where, problems);
  const topPair = Object.hasOwn(top, "top") ? pair(top["top"], "top", inside(where, "top"), problems) : null;
  const bridge = !Object.hasOwn(top, "bridge") || top["bridge"] === null ? null : pair(top["bridge"], "bridge", inside(where, "bridge"), problems);
  const frozen = frozenList(top, where, problems);
  const requireWrongVersionPerGoal = booleanField(top, "requireWrongVersionPerGoal", where, problems);

  // A type, a value of it, a statement and a theorem are four different things: one name cannot be two of them.
  const named: [string, string][] = [];
  if (implementationType !== null) named.push(["implementationType", implementationType]);
  if (implementation !== null) named.push(["implementation", implementation]);
  for (const goal of goalList ?? []) named.push([`goals[${goal.id - 1}].statement`, goal.statement], [`goals[${goal.id - 1}].theorem`, goal.theorem]);
  if (topPair !== null) named.push(["top.statement", topPair.statement], ["top.theorem", topPair.theorem]);
  if (bridge !== null) named.push(["bridge.statement", bridge.statement], ["bridge.theorem", bridge.theorem]);
  reportRepeats(MANIFEST_FILE, "a Lean name", named, problems);

  if (problems.length > 0) return fail(problems);
  if (component === null || implementationType === null || implementation === null || goalList === null || topPair === null || frozen === null || requireWrongVersionPerGoal === null) {
    // Unreachable while every null above comes with a problem line; kept so a future gap fails closed.
    return fail([`${MANIFEST_FILE} could not be read`]);
  }
  return ok({ factory: 1, component, implementationType, implementation, goals: goalList, top: topPair, bridge, frozen, requireWrongVersionPerGoal });
}

/** The manifest of the component in `dir`. Its `component` must be the folder's own name. */
export function readManifest(dir: string): Result<Manifest> {
  const file = readTextFile(join(dir, MANIFEST_FILE), MANIFEST_FILE);
  if (file.kind === "absent") return fail([`${MANIFEST_FILE} is missing`]);
  if (file.kind === "problem") return fail([file.problem]);
  return parseManifest(file.text, basename(resolve(dir)));
}
