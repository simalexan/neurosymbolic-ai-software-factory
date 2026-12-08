// The type a component's tools/model.ts default-exports: the search tool's own copy of the machine
// that Model.lean defines. The two copies are written by hand and can differ. That is safe: Lean
// recomputes every step of every certificate with its own step function and refuses a certificate
// that came from a different machine. This copy is never trusted; it only has to be easy to get right.
//
// A component's tools/model.ts:
//
//   import { canonicalKey, defineModel, leanRecord } from "../../../.claude/factory/src/evidence/model.ts";
//
//   type State = { pressed: boolean; rings: number };
//   type Event = "press" | "ring";
//
//   export default defineModel<State, Event>({
//     switches: ["once"],
//     events: ["press", "ring"],
//     init: { pressed: false, rings: 0 },
//     step: (s, e, off) => { ... return a new state; never change `s` ... },
//     bad: { Q1: (s) => s.rings >= 2 },
//     key: canonicalKey,
//     leanState: (s) => leanRecord({ pressed: s.pressed, rings: s.rings }),
//     leanEvent: (e) => `Model.Event.${e}`,
//   });
import { compareCodeUnits } from "../util/paths.ts";
import { stableStringify } from "../util/stable-json.ts";

export { leanRecord } from "./lean-term.ts";

export type Model<S, E> = {
  /** The ids of the switches `step` understands. The same ids as model.json's `switches`. */
  readonly switches: readonly string[];
  /** The events, in the order of the Lean machine's `events` list. A certificate lists one successor per event in this order. */
  readonly events: readonly E[];
  /** The start state: the Lean machine's `init`. */
  readonly init: S;
  /**
   * One step. `off` holds the ids of the switches that are removed; `off.has("once")` is true when
   * the rule or assumption "once" is switched off. Total and deterministic. It returns a new state
   * and never changes `state`: listed states are frozen, so a change throws.
   */
  readonly step: (state: S, event: E, off: ReadonlySet<string>) => S;
  /** One predicate per question id of model.json: true of a state where the thing asked about has happened. */
  readonly bad: Readonly<Record<string, (state: S) => boolean>>;
  /** A canonical string: two states are the same state exactly when their keys are equal. */
  readonly key: (state: S) => string;
  /** The state as a closed Lean term on one line, of the state type model.json names: one name, or one bracketed group. */
  readonly leanState: (state: S) => string;
  /** The event as a Lean term of the event type model.json names: its full constant name, or one bracketed group. */
  readonly leanEvent: (event: E) => string;
};

/** What model.json contributes to the comparison: its switch ids and its question ids. */
export type ModelIds = {
  readonly switches: readonly { readonly id: string }[];
  readonly questions: readonly { readonly id: string }[];
};

/** Thrown by defineModel. `problems` holds one line per problem, each starting with "tools/model.ts: ". */
export class ModelError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(problems.join("\n"));
    this.name = "ModelError";
    this.problems = [...problems];
  }
}

const FILE = "tools/model.ts";
const FUNCTION_KEYS = ["step", "key", "leanState", "leanEvent"] as const;
const KEYS: readonly string[] = ["switches", "events", "init", "bad", ...FUNCTION_KEYS];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function quoted(ids: readonly string[]): string {
  return ids.length === 0 ? "none" : [...ids].sort(compareCodeUnits).map((id) => JSON.stringify(id)).join(", ");
}

/** Ids that one side has and the other lacks, as problem lines. */
function compareIds(what: string, here: readonly string[], there: readonly string[], problems: string[]): void {
  const missing = there.filter((id) => !here.includes(id));
  const extra = here.filter((id) => !there.includes(id));
  if (missing.length > 0) problems.push(`${FILE}: ${what} of model.json missing here: ${quoted(missing)}`);
  if (extra.length > 0) problems.push(`${FILE}: ${what} that model.json does not list: ${quoted(extra)}`);
}

/**
 * Every problem with a model definition, one line each; empty when there is none. With `modelFile`
 * it also requires the same switch ids and the same question ids as model.json. It reads the
 * shape only and calls none of the definition's functions.
 */
export function modelProblems(definition: unknown, modelFile?: ModelIds): string[] {
  if (!isRecord(definition)) return [`${FILE}: the default export must be a model definition (use defineModel)`];
  const problems: string[] = [];
  for (const key of Object.keys(definition).sort(compareCodeUnits)) {
    if (!KEYS.includes(key)) problems.push(`${FILE}: ${key} is an unknown key`);
  }
  for (const key of KEYS) {
    if (!Object.hasOwn(definition, key)) problems.push(`${FILE}: ${key} is missing`);
  }

  let switches: string[] | null = null;
  if (Object.hasOwn(definition, "switches")) {
    const value = definition["switches"];
    if (Array.isArray(value) && value.every((id) => typeof id === "string")) {
      switches = value;
      const repeated = switches.filter((id, index) => switches?.indexOf(id) !== index);
      if (repeated.length > 0) problems.push(`${FILE}: switches lists an id more than once: ${quoted([...new Set(repeated)])}`);
    } else {
      problems.push(`${FILE}: switches must be a list of switch ids`);
    }
  }

  if (Object.hasOwn(definition, "events")) {
    const value = definition["events"];
    if (!Array.isArray(value)) problems.push(`${FILE}: events must be a list`);
    // A machine without events is asked only about its start state: every "no" would be empty.
    else if (value.length === 0) problems.push(`${FILE}: events must list at least one event`);
  }

  if (Object.hasOwn(definition, "init") && definition["init"] === undefined) problems.push(`${FILE}: init must be the start state`);

  for (const key of FUNCTION_KEYS) {
    if (Object.hasOwn(definition, key) && typeof definition[key] !== "function") problems.push(`${FILE}: ${key} must be a function`);
  }

  let questions: string[] | null = null;
  if (Object.hasOwn(definition, "bad")) {
    const value = definition["bad"];
    if (isRecord(value) && Object.values(value).every((predicate) => typeof predicate === "function")) {
      questions = Object.keys(value);
      if (questions.length === 0) problems.push(`${FILE}: bad must hold at least one predicate`);
    } else {
      problems.push(`${FILE}: bad must map each question id to a function from a state to true or false`);
    }
  }

  if (modelFile !== undefined) {
    if (switches !== null) compareIds("switch ids", switches, modelFile.switches.map((entry) => entry.id), problems);
    if (questions !== null) compareIds("question ids", questions, modelFile.questions.map((entry) => entry.id), problems);
  }
  return problems;
}

/**
 * Checks a model definition and returns it, frozen. Throws a ModelError that lists every problem.
 * A tools/model.ts calls it with the definition alone. The tools call it again with the component's
 * model.json before any search, so a definition and a model.json that name different switches or
 * different questions never get as far as an answer.
 */
export function defineModel<S, E>(definition: Model<S, E>, modelFile?: ModelIds): Model<S, E> {
  const problems = modelProblems(definition, modelFile);
  if (problems.length > 0) throw new ModelError(problems);
  return Object.freeze({ ...definition, switches: Object.freeze([...definition.switches]), events: Object.freeze([...definition.events]), bad: Object.freeze({ ...definition.bad }) });
}

function requirePlainData(value: unknown): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("canonicalKey: a state may not hold NaN or an infinite number");
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) requirePlainData(item);
    return;
  }
  const prototype: unknown = typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
  // A Map or a Set would print as {} whatever it holds, and two different states would share a key.
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("canonicalKey: a state must be plain data (numbers, strings, true, false, null, lists and plain objects)");
  }
  for (const item of Object.values(value as Record<string, unknown>)) requirePlainData(item);
}

/** A ready-made `key` for states that are plain data: the state as JSON with sorted keys. */
export function canonicalKey(state: unknown): string {
  requirePlainData(state);
  return stableStringify(state);
}
