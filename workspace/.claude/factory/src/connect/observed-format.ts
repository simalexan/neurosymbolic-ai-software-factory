// connect/observed.json: production's own decision step, observed by a harness that lives with
// production, through a person-approved abstraction. This is its strict reader and its one writer,
// used by the harness (to write), by the generator of Observed.lean, by the gate's `observed` check
// and by the CI re-run, so all of them read one byte form.
//
// The format, version 1. Every key is required and no other key is allowed. The file is written in
// one layout only (renderObserved): the top level over several lines, each state, row and trace on
// one line of canonical JSON. The reader re-renders what it parsed and refuses any other bytes, so
// a file edited by hand in another layout is refused here, and one edited in this layout is caught
// by the CI re-run, which compares the bytes the harness writes at the recorded commit.
//
//   {
//   "observed": 1,
//   "component": "bell",
//   "production": {"alpha":"<sha256>","commit":"<40 hex>","harness":"<sha256>"},
//   "calls": [{"concretizations":2,"name":"press"},{"concretizations":1,"name":"noise"}],
//   "views": [{"name":"rung","type":"bool"}],
//   "states": [
//   {"abstract":{"rung":false},"concretizations":1,"id":0,"views":{"rung":false}},
//   ...
//   ],
//   "rows": [
//   {"call":"press","next":1,"response":"ring","state":0},
//   {"call":"noise","state":3,"throws":"TypeError"},
//   ...
//   ],
//   "traces": [
//   {"calls":["press","press"],"responses":["ring","silent"],"source":"Wrong.noDedupe_breaks_goal1","states":[1,1]}
//   ],
//   "histories": {"depth":6,"runs":252}
//   }
//
// - production.commit is the commit of the repository that holds the adapter, or null when there
//   is none to record: the adapter's folder is in no git repository, or the repository has no
//   commit yet. With null the CI re-run can only compare the bytes the working tree's production
//   gives now; the gate's line and the report say that no commit was recorded.
// - states[0] is the abstraction of production's initial record; ids run 0, 1, 2 in order.
// - `abstract` is what the abstraction made of a production record: a flat object of booleans,
//   whole numbers and short words. It never reaches Lean; it is there for the person.
// - rows: exactly one per state and call, by state and then in the order of `calls`. A row names
//   the next state and the response, or the name of the error production threw.
// - A call, a response or a view value of type ctor is a constructor name of the Spec's type,
//   written `.name` in Observed.lean, where Lean elaborates it against the Spec.
// - histories: every sequence of up to `depth` calls (1 to 64; the adapter sets it, and the person
//   approves the adapter) was run on production from its own initial record, `runs` steps in all.
//
// What the format leaves out: whether the rows are what production does. That rests on the CI
// re-run (the harness at the recorded commit writes these bytes), on the harness, and on the
// abstraction, which a person approves by its hash.
import { arrayField, inside, objectWithKeys, reportRepeats, shown, stringField, type Where } from "../component/json-fields.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseStrictJson, type JsonObject, type JsonValue } from "../component/strict-json.ts";
import { isComponentName } from "../component/workspace.ts";
import { stableStringify } from "../util/stable-json.ts";
import { reservedWordProblem } from "./reserved-names.ts";

export const OBSERVED_JSON = "connect/observed.json";

/** How a line names a run with no commit recorded. */
export const NO_COMMIT = "with no commit recorded (no repository around the adapter, or no commit yet)";

/** The words for where the harness ran: at a commit, or plainly with none. Every tool line and the report use them. */
export function atCommit(commit: string | null): string {
  return commit === null ? NO_COMMIT : `at commit ${commit}`;
}

export type ViewType = "bool" | "nat" | "ctor";
export type ViewValue = boolean | number | string;
export type AbstractValue = boolean | number | string;

export type ObservedCall = { readonly name: string; readonly concretizations: number };
export type ObservedView = { readonly name: string; readonly type: ViewType };
export type ObservedState = {
  readonly id: number;
  readonly abstract: Readonly<Record<string, AbstractValue>>;
  readonly views: Readonly<Record<string, ViewValue>>;
  readonly concretizations: number;
};
export type ObservedRow =
  | { readonly state: number; readonly call: string; readonly next: number; readonly response: string }
  | { readonly state: number; readonly call: string; readonly throws: string };
export type ObservedTrace = { readonly source: string; readonly calls: readonly string[]; readonly responses: readonly string[]; readonly states: readonly number[] };
/** `commit` is null when no commit was recorded: no repository around the adapter, or one with no commit yet. */
export type ObservedProduction = { readonly commit: string | null; readonly harness: string; readonly alpha: string };
/** Every call sequence up to `depth` calls was run on production from its real initial record; `runs` steps in all. */
export type ObservedHistories = { readonly depth: number; readonly runs: number };

export type ObservedFile = {
  readonly observed: 1;
  readonly component: string;
  readonly production: ObservedProduction;
  readonly calls: readonly ObservedCall[];
  readonly views: readonly ObservedView[];
  readonly states: readonly ObservedState[];
  readonly rows: readonly ObservedRow[];
  readonly traces: readonly ObservedTrace[];
  readonly histories: ObservedHistories;
};

const TOP_KEYS = ["observed", "component", "production", "calls", "views", "states", "rows", "traces", "histories"];
const HISTORY_KEYS = ["depth", "runs"];
const PRODUCTION_KEYS = ["commit", "harness", "alpha"];
const CALL_KEYS = ["name", "concretizations"];
const VIEW_KEYS = ["name", "type"];
const STATE_KEYS = ["id", "abstract", "views", "concretizations"];
const STEP_ROW_KEYS = ["state", "call", "next", "response"];
const THROW_ROW_KEYS = ["state", "call", "throws"];
const TRACE_KEYS = ["source", "calls", "responses", "states"];

const WORD = /^[a-z][A-Za-z0-9]*$/;
const ERROR_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const ABSTRACT_TEXT = /^[A-Za-z0-9_.:-]*$/;
const SOURCE = /^[A-Za-z0-9_.:' -]+$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const MAX_WORD = 64;

// Sizes, from the measurements in the prototype (Lean 4.36.0, arm64 Mac, one lean process at -M 4096):
// the enumeration shape of Observed.lean took 0.5 s at 200 states and about 15 s at 1,000 (the
// proofs by cases another 21 s and 2.7 GB, with maxHeartbeats raised); at 2,500 its
// `deriving DecidableEq` alone ran out of the default heartbeats.
export const MAX_STATES = 1000;
export const MAX_CALLS = 64;
export const MAX_VIEWS = 16;
export const MAX_ROWS = 4000;
export const MAX_TRACES = 256;
export const MAX_TRACE_LENGTH = 1024;
/** Every history up to this many calls is run: at least one, so a hidden counter has a chance to show. */
export const MIN_HISTORY_DEPTH = 1;
export const MAX_HISTORY_DEPTH = 64;
const MAX_ABSTRACT_FIELDS = 32;

function wordProblem(name: string): string | null {
  if (!WORD.test(name) || name.length > MAX_WORD) return `must start with a small letter and hold at most ${MAX_WORD} letters and digits`;
  const reserved = reservedWordProblem(name);
  return reserved === null ? null : `may not be ${JSON.stringify(name)}: ${reserved}`;
}

function wordAt(value: JsonValue | undefined, at: string, problems: string[]): string | null {
  if (typeof value !== "string") {
    problems.push(`${at} must be a string, found ${shown(value)}`);
    return null;
  }
  const problem = wordProblem(value);
  if (problem !== null) {
    problems.push(`${at} ${problem}, found ${shown(value)}`);
    return null;
  }
  return value;
}

function countAt(value: JsonValue | undefined, at: string, problems: string[]): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  problems.push(`${at} must be a whole number from 1 up, found ${shown(value)}`);
  return null;
}

function idAt(value: JsonValue | undefined, at: string, count: number, problems: string[]): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < count) return value;
  problems.push(`${at} must be the id of a state (0 to ${count - 1}), found ${shown(value)}`);
  return null;
}

function tooMany(file: string, key: string, count: number, limit: number, problems: string[]): boolean {
  if (count <= limit) return false;
  problems.push(`${file}: ${key} holds ${count} entries, and the limit is ${limit}`);
  return true;
}

function readProduction(top: JsonObject, where: Where, problems: string[]): ObservedProduction | null {
  if (!Object.hasOwn(top, "production")) return null;
  const here = inside(where, "production");
  const object = objectWithKeys(top["production"], "production", here, PRODUCTION_KEYS, problems);
  if (object === null) return null;
  // null is the one other value: no commit was recorded.
  const rawCommit = object["commit"];
  const commitOk = rawCommit === null || (typeof rawCommit === "string" && COMMIT.test(rawCommit));
  if (Object.hasOwn(object, "commit") && !commitOk) problems.push(`${where.file}: production.commit must be a commit id of 40 lowercase hex digits, or null when no commit was recorded, found ${shown(rawCommit)}`);
  const harness = stringField(object, "harness", here, problems);
  const alpha = stringField(object, "alpha", here, problems);
  for (const [key, value] of [["harness", harness], ["alpha", alpha]] as const) {
    if (value !== null && !SHA256.test(value)) problems.push(`${where.file}: production.${key} must be a SHA-256 of 64 lowercase hex digits, found ${shown(value)}`);
  }
  if (!Object.hasOwn(object, "commit") || !commitOk || harness === null || alpha === null || !SHA256.test(harness) || !SHA256.test(alpha)) return null;
  return { commit: typeof rawCommit === "string" ? rawCommit : null, harness, alpha };
}

function readCalls(top: JsonObject, where: Where, problems: string[]): ObservedCall[] | null {
  const list = arrayField(top, "calls", where, problems);
  if (list === null || tooMany(where.file, "calls", list.length, MAX_CALLS, problems)) return null;
  if (list.length === 0) problems.push(`${where.file}: calls must list at least one call`);
  const out: ObservedCall[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `calls[${index}]`);
    const object = objectWithKeys(entry, `calls[${index}]`, here, CALL_KEYS, problems);
    if (object === null) return;
    const name = Object.hasOwn(object, "name") ? wordAt(object["name"], `${where.file}: calls[${index}].name`, problems) : null;
    const count = Object.hasOwn(object, "concretizations") ? countAt(object["concretizations"], `${where.file}: calls[${index}].concretizations`, problems) : null;
    if (name !== null && count !== null) out.push({ name, concretizations: count });
  });
  reportRepeats(where.file, "a call", out.map((call, index) => [`calls[${index}].name`, call.name] as const), problems);
  return out.length === list.length && list.length > 0 ? out : null;
}

function readViews(top: JsonObject, where: Where, problems: string[]): ObservedView[] | null {
  const list = arrayField(top, "views", where, problems);
  if (list === null || tooMany(where.file, "views", list.length, MAX_VIEWS, problems)) return null;
  const out: ObservedView[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `views[${index}]`);
    const object = objectWithKeys(entry, `views[${index}]`, here, VIEW_KEYS, problems);
    if (object === null) return;
    const name = Object.hasOwn(object, "name") ? wordAt(object["name"], `${where.file}: views[${index}].name`, problems) : null;
    const type = object["type"];
    if (Object.hasOwn(object, "type") && type !== "bool" && type !== "nat" && type !== "ctor") problems.push(`${where.file}: views[${index}].type must be "bool", "nat" or "ctor", found ${shown(type)}`);
    if (name !== null && (type === "bool" || type === "nat" || type === "ctor")) out.push({ name, type });
  });
  // The generator writes the handler's own fields State, init and step itself.
  for (const view of out) {
    if (view.name === "init" || view.name === "step") problems.push(`${where.file}: a view may not be called ${JSON.stringify(view.name)}: Observed.lean writes that field itself`);
  }
  reportRepeats(where.file, "a view", out.map((view, index) => [`views[${index}].name`, view.name] as const), problems);
  return out.length === list.length ? out : null;
}

function readAbstract(value: JsonValue | undefined, at: string, problems: string[]): Record<string, AbstractValue> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    problems.push(`${at} must be an object, found ${shown(value)}`);
    return null;
  }
  const keys = Object.keys(value);
  if (keys.length > MAX_ABSTRACT_FIELDS) problems.push(`${at} has ${keys.length} fields, and the limit is ${MAX_ABSTRACT_FIELDS}`);
  const out: Record<string, AbstractValue> = {};
  let bad = keys.length > MAX_ABSTRACT_FIELDS;
  for (const key of keys) {
    const field = value[key];
    if (!WORD.test(key) || key.length > MAX_WORD) {
      problems.push(`${at} has a field ${shown(key)}: a field starts with a small letter and holds letters and digits only`);
      bad = true;
    } else if (typeof field === "boolean" || (typeof field === "number" && Number.isSafeInteger(field)) || (typeof field === "string" && field.length <= MAX_WORD && ABSTRACT_TEXT.test(field))) {
      out[key] = field;
    } else {
      problems.push(`${at}.${key} must be true, false, a whole number or a short word, found ${shown(field)}`);
      bad = true;
    }
  }
  return bad ? null : out;
}

function viewValueAt(value: JsonValue | undefined, view: ObservedView, at: string, problems: string[]): ViewValue | null {
  if (view.type === "bool") {
    if (typeof value === "boolean") return value;
    problems.push(`${at} must be true or false (a bool view), found ${shown(value)}`);
    return null;
  }
  if (view.type === "nat") {
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
    problems.push(`${at} must be a whole number from 0 up (a nat view), found ${shown(value)}`);
    return null;
  }
  return wordAt(value, at, problems);
}

function readStates(top: JsonObject, views: readonly ObservedView[] | null, where: Where, problems: string[]): ObservedState[] | null {
  const list = arrayField(top, "states", where, problems);
  if (list === null || tooMany(where.file, "states", list.length, MAX_STATES, problems)) return null;
  if (list.length === 0) problems.push(`${where.file}: states must list at least one state, the start`);
  if (views === null) return null;
  const out: ObservedState[] = [];
  const keys = new Map<string, number>();
  list.forEach((entry, index) => {
    const here = inside(where, `states[${index}]`);
    const object = objectWithKeys(entry, `states[${index}]`, here, STATE_KEYS, problems);
    if (object === null) return;
    const at = `${where.file}: states[${index}]`;
    if (Object.hasOwn(object, "id") && object["id"] !== index) problems.push(`${at}.id must be ${index} (ids run 0, 1, 2 in order), found ${shown(object["id"])}`);
    const abstract = Object.hasOwn(object, "abstract") ? readAbstract(object["abstract"], `${at}.abstract`, problems) : null;
    const count = Object.hasOwn(object, "concretizations") ? countAt(object["concretizations"], `${at}.concretizations`, problems) : null;
    const viewObject = Object.hasOwn(object, "views")
      ? objectWithKeys(
          object["views"],
          `states[${index}].views`,
          inside(here, "views"),
          views.map((view) => view.name),
          problems,
        )
      : null;
    const values: Record<string, ViewValue> = {};
    let viewsOk = viewObject !== null;
    if (viewObject !== null) {
      for (const view of views) {
        if (!Object.hasOwn(viewObject, view.name)) {
          viewsOk = false;
          continue;
        }
        const value = viewValueAt(viewObject[view.name], view, `${at}.views.${view.name}`, problems);
        if (value === null) viewsOk = false;
        else values[view.name] = value;
      }
    }
    if (abstract !== null) {
      const key = stableStringify(abstract);
      const first = keys.get(key);
      if (first === undefined) keys.set(key, index);
      else problems.push(`${at}.abstract repeats states[${first}].abstract (one abstract state, one id)`);
    }
    if (object["id"] === index && abstract !== null && count !== null && viewsOk) out.push({ id: index, abstract, views: values, concretizations: count });
  });
  return out.length === list.length && list.length > 0 ? out : null;
}

function readRows(top: JsonObject, calls: readonly ObservedCall[], states: readonly ObservedState[], where: Where, problems: string[]): ObservedRow[] | null {
  const list = arrayField(top, "rows", where, problems);
  if (list === null || tooMany(where.file, "rows", list.length, MAX_ROWS, problems)) return null;
  const expected = states.length * calls.length;
  if (list.length !== expected) {
    problems.push(`${where.file}: rows must hold exactly one row per state and call (${states.length} times ${calls.length} is ${expected}), found ${list.length}`);
    return null;
  }
  const out: ObservedRow[] = [];
  list.forEach((entry, index) => {
    const state = Math.floor(index / calls.length);
    const call = calls[index % calls.length]?.name ?? "";
    const here = inside(where, `rows[${index}]`);
    const at = `${where.file}: rows[${index}]`;
    const throws = typeof entry === "object" && entry !== null && !Array.isArray(entry) && Object.hasOwn(entry, "throws");
    const object = objectWithKeys(entry, `rows[${index}]`, here, throws ? THROW_ROW_KEYS : STEP_ROW_KEYS, problems);
    if (object === null) return;
    if (Object.hasOwn(object, "state") && object["state"] !== state) problems.push(`${at}.state must be ${state} (rows run by state, then by call in the order of calls), found ${shown(object["state"])}`);
    if (Object.hasOwn(object, "call") && object["call"] !== call) problems.push(`${at}.call must be ${JSON.stringify(call)} (rows run by state, then by call in the order of calls), found ${shown(object["call"])}`);
    if (object["state"] !== state || object["call"] !== call) return;
    if (throws) {
      const name = object["throws"];
      if (typeof name === "string" && ERROR_NAME.test(name) && name.length <= MAX_WORD) out.push({ state, call, throws: name });
      else problems.push(`${at}.throws must be the name of an error, found ${shown(name)}`);
      return;
    }
    const next = Object.hasOwn(object, "next") ? idAt(object["next"], `${at}.next`, states.length, problems) : null;
    const response = Object.hasOwn(object, "response") ? wordAt(object["response"], `${at}.response`, problems) : null;
    if (next !== null && response !== null) out.push({ state, call, next, response });
  });
  return out.length === list.length ? out : null;
}

function readTraces(top: JsonObject, calls: readonly ObservedCall[], states: readonly ObservedState[], where: Where, problems: string[]): ObservedTrace[] | null {
  const list = arrayField(top, "traces", where, problems);
  if (list === null || tooMany(where.file, "traces", list.length, MAX_TRACES, problems)) return null;
  const callNames = new Set(calls.map((call) => call.name));
  const out: ObservedTrace[] = [];
  list.forEach((entry, index) => {
    const here = inside(where, `traces[${index}]`);
    const at = `${where.file}: traces[${index}]`;
    const object = objectWithKeys(entry, `traces[${index}]`, here, TRACE_KEYS, problems);
    if (object === null) return;
    const source = stringField(object, "source", here, problems);
    if (source !== null && (!SOURCE.test(source) || source.length > 200)) problems.push(`${at}.source must be one line of letters, digits, spaces and _ . : ' -, at most 200 characters, found ${shown(source)}`);
    const callList = arrayField(object, "calls", here, problems);
    const responseList = arrayField(object, "responses", here, problems);
    const stateList = arrayField(object, "states", here, problems);
    if (callList === null || responseList === null || stateList === null || source === null) return;
    if (callList.length === 0 || callList.length > MAX_TRACE_LENGTH) {
      problems.push(`${at}.calls must hold 1 to ${MAX_TRACE_LENGTH} calls, found ${callList.length}`);
      return;
    }
    if (responseList.length !== callList.length || stateList.length !== callList.length) {
      problems.push(`${at} must hold as many responses and states as calls`);
      return;
    }
    const tCalls: string[] = [];
    const tResponses: string[] = [];
    const tStates: number[] = [];
    callList.forEach((value, step) => {
      if (typeof value === "string" && callNames.has(value)) tCalls.push(value);
      else problems.push(`${at}.calls[${step}] must be one of the calls, found ${shown(value)}`);
      const response = wordAt(responseList[step], `${at}.responses[${step}]`, problems);
      if (response !== null) tResponses.push(response);
      const state = idAt(stateList[step], `${at}.states[${step}]`, states.length, problems);
      if (state !== null) tStates.push(state);
    });
    if (tCalls.length === callList.length && tResponses.length === callList.length && tStates.length === callList.length && SOURCE.test(source) && source.length <= 200) {
      out.push({ source, calls: tCalls, responses: tResponses, states: tStates });
    }
  });
  return out.length === list.length ? out : null;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

/** The one byte form of observed.json: the top level over several lines, each entry of a list on a line of its own. */
export function renderObserved(file: ObservedFile): string {
  const list = (key: string, entries: readonly unknown[]): string => (entries.length === 0 ? `"${key}": []` : `"${key}": [\n${entries.map((entry) => stableStringify(entry)).join(",\n")}\n]`);
  const lines = [
    "{",
    `"observed": 1,`,
    `"component": ${JSON.stringify(file.component)},`,
    `"production": ${stableStringify(file.production)},`,
    `"calls": ${stableStringify(file.calls)},`,
    `"views": ${stableStringify(file.views)},`,
    `${list("states", file.states)},`,
    `${list("rows", file.rows)},`,
    `${list("traces", file.traces)},`,
    `"histories": ${stableStringify(file.histories)}`,
    "}",
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * The observed step in `text`, frozen, or every problem found, one line each. Refuses a file that
 * is not byte for byte what renderObserved writes for its content.
 */
export function parseObserved(text: string, file: string = OBSERVED_JSON): Result<ObservedFile> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${file} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file, path: "" };
  const top = objectWithKeys(json.value, "the file", where, TOP_KEYS, problems);
  if (top === null) return fail(problems);
  if (Object.hasOwn(top, "observed") && top["observed"] !== 1) problems.push(`${file}: observed must be 1 (the version of this format), found ${shown(top["observed"])}`);
  const component = stringField(top, "component", where, problems);
  if (component !== null && !isComponentName(component)) problems.push(`${file}: component must be a component name, found ${shown(component)}`);
  const production = readProduction(top, where, problems);
  const calls = readCalls(top, where, problems);
  const views = readViews(top, where, problems);
  const states = readStates(top, views, where, problems);
  const rows = calls !== null && states !== null ? readRows(top, calls, states, where, problems) : null;
  const traces = calls !== null && states !== null ? readTraces(top, calls, states, where, problems) : null;
  let histories: ObservedHistories | null = null;
  if (Object.hasOwn(top, "histories")) {
    const object = objectWithKeys(top["histories"], "histories", inside(where, "histories"), HISTORY_KEYS, problems);
    const depth = object?.["depth"];
    const runs = object?.["runs"];
    if (object !== null && typeof depth === "number" && Number.isSafeInteger(depth) && depth >= MIN_HISTORY_DEPTH && depth <= MAX_HISTORY_DEPTH && typeof runs === "number" && Number.isSafeInteger(runs) && runs >= 1) histories = { depth, runs };
    else if (object !== null) problems.push(`${file}: histories must hold depth (${MIN_HISTORY_DEPTH} to ${MAX_HISTORY_DEPTH}) and runs (a whole number from 1 up), found ${shown(top["histories"])}`);
  }
  if (problems.length > 0) return fail(problems);
  if (component === null || production === null || calls === null || views === null || states === null || rows === null || traces === null || histories === null) return fail([`${file} could not be read`]);
  const value: ObservedFile = { observed: 1, component, production, calls, views, states, rows, traces, histories };
  if (renderObserved(value) !== text) return fail([`${file} is not byte for byte what the harness writes for its content (it was edited, or written by another program)`]);
  return ok(deepFreeze(value));
}

/** The rows that are not a step: production threw. Observed.lean cannot be a total handler while there is one. */
export function throwingRows(file: ObservedFile): { state: number; call: string; throws: string }[] {
  return file.rows.flatMap((row) => ("throws" in row ? [row] : []));
}
