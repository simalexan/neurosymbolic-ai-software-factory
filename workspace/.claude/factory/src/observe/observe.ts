// The harness: runs production's own decision code on every abstract state and call that can be
// reached from production's initial record, through a person-approved abstraction, and returns
// the rows of connect/observed.json. It lives with production and runs with production; the gate
// never runs it. CI runs it again at the recorded commit and compares the bytes.
//
// An adapter (the component's connect/production/alpha.ts in the sample) binds four things:
// - production: its own initial record and its own step function, imported, not copied;
// - alpha (α): a production record to an abstract state (a flat object of booleans, whole numbers
//   and short words), and a production response to the name of a constructor of Spec.Response;
// - gamma (γ): an abstract state to one or more production records, and a Spec call to one or more
//   production messages. More than one concretization is how hidden state is found;
// - views: per view of Spec.Handler, its type and its value on a production record.
//
// The search, breadth first from α(init): state 0 is α(init); states are expanded in id order and
// calls in the adapter's order, so the same production gives the same file. For one abstract state
// a and one call c it runs every record of γ(a) with every message of γ(c), each twice, and asks:
// - γ is a right inverse of α: α(r) = a for every r of γ(a), and the views agree on all of γ(a);
// - the step is deterministic: the two runs give the same record and the same response;
// - the outcome is a function of (a, c): every pair gives the same α of the new record and the
//   same response, or every pair throws the same error. Otherwise the abstraction hides state that
//   production's step reads, and no file is written: that goes back to the person who approved α.
// A step that throws for every concretization is recorded as such (`throws`): production's step
// is partial there, and Observed.lean will refuse to be a handler. That is a finding.
//
// Traces: each listed sequence of Spec calls (the wrong versions' witnesses, the "yes" traces of
// the certificates) is run on production from its real initial record, once per message index j
// (the j-th message of γ(c) for each call, cycling). After each call the abstract state and
// response must be the ones the table gives; otherwise the abstraction hides state along a real
// history, and no file is written.
//
// Histories: every sequence of up to historyDepth calls (required, 1 to 64) is run the same way,
// from production's real initial record, once per message index. Production's own record carries
// what α hides (counters, ids), so a decision that reads it shows up here as a step the table does
// not give, and no file is written.
//
// What it shows, and what it does not: every row is what production's code did on the
// concretizations tried. That the same holds for every production record with the same abstraction
// is tested on those concretizations, on the traces and on the histories, not proven. Determinism
// is tested by running each step twice; code that reads the clock or a random number can pass.
import { stableStringify } from "../util/stable-json.ts";
import { MAX_HISTORY_DEPTH, MIN_HISTORY_DEPTH } from "../connect/observed-format.ts";
import type { AbstractValue, ObservedCall, ObservedHistories, ObservedRow, ObservedState, ObservedTrace, ObservedView, ViewType, ViewValue } from "../connect/observed-format.ts";

/** The most production steps the history replay runs; past it the adapter's depth is refused, not cut short. */
export const MAX_HISTORY_RUNS = 2_000_000;

export type Abstract = Readonly<Record<string, AbstractValue>>;
export type ViewSpec<P> = { readonly type: ViewType; readonly of: (record: P) => ViewValue };

export type Adapter<P, Q, R> = {
  readonly component: string;
  readonly production: {
    /** Production's own initial record. */
    readonly init: () => P;
    /** Production's own decision code: one record and one message in, the new record and the response out. */
    readonly step: (record: P, message: Q) => { readonly record: P; readonly response: R };
  };
  readonly alpha: {
    readonly state: (record: P) => Abstract;
    /** The name of a constructor of the Spec's response type. */
    readonly response: (response: R) => string;
  };
  readonly gamma: {
    /** At least one record; each must map back to `abstract` under α. */
    readonly state: (abstract: Abstract) => readonly P[];
    /** At least one message for each call of `calls`. */
    readonly call: (call: string) => readonly Q[];
  };
  /** The constructors of the Spec's call type, every one, in the order Lean declares them. */
  readonly calls: readonly string[];
  readonly views: Readonly<Record<string, ViewSpec<P>>>;
  readonly traces: readonly { readonly source: string; readonly calls: readonly string[] }[];
  /**
   * Every sequence of calls up to this length is run on production from its real initial record,
   * and each step compared with the table. Required, 1 to 64: the floor the person approves with
   * the adapter, and the depth the report states.
   */
  readonly historyDepth: number;
  /** The search stops with a finding past this many abstract states. */
  readonly maxStates: number;
};

export function defineAdapter<P, Q, R>(adapter: Adapter<P, Q, R>): Adapter<P, Q, R> {
  return Object.freeze(adapter);
}

/** What the harness observed: everything of observed.json but the production block, or the findings that stopped it. */
export type Observation =
  | { readonly ok: true; readonly calls: ObservedCall[]; readonly views: ObservedView[]; readonly states: ObservedState[]; readonly rows: ObservedRow[]; readonly traces: ObservedTrace[]; readonly histories: ObservedHistories }
  | { readonly ok: false; readonly findings: string[] };

type Outcome = { kind: "step"; next: string; response: string } | { kind: "throws"; error: string };

function errorName(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error;
  return /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(name) ? name : "Error";
}

function sameOutcome(a: Outcome, b: Outcome): boolean {
  return stableStringify(a) === stableStringify(b);
}

function describe(outcome: Outcome): string {
  return outcome.kind === "throws" ? `throws ${outcome.error}` : `goes to ${outcome.next} and answers ${outcome.response}`;
}

/** Runs the search and the traces. Pure apart from what production's code does. */
export function observe<P, Q, R>(adapter: Adapter<P, Q, R>): Observation {
  const findings: string[] = [];
  const keys: string[] = [];
  const abstracts: Abstract[] = [];
  const idOf = new Map<string, number>();
  const add = (abstract: Abstract): number => {
    const key = stableStringify(abstract);
    const known = idOf.get(key);
    if (known !== undefined) return known;
    const id = keys.length;
    keys.push(key);
    abstracts.push(abstract);
    idOf.set(key, id);
    return id;
  };
  const viewNames = Object.keys(adapter.views).sort();
  const run = (record: P, message: Q): { record: P; response: R } | { error: string } => {
    try {
      return adapter.production.step(structuredClone(record), structuredClone(message));
    } catch (error) {
      return { error: errorName(error) };
    }
  };

  const depth = adapter.historyDepth;
  if (!Number.isSafeInteger(depth) || depth < MIN_HISTORY_DEPTH || depth > MAX_HISTORY_DEPTH) {
    return { ok: false, findings: [`the adapter's historyDepth must be a whole number from ${MIN_HISTORY_DEPTH} to ${MAX_HISTORY_DEPTH}, found ${String(depth)}: every history up to that many calls is run on production`] };
  }

  const messages = new Map<string, readonly Q[]>();
  for (const call of adapter.calls) {
    const list = adapter.gamma.call(call);
    if (list.length === 0) findings.push(`γ gives no production message for the call ${call}`);
    messages.set(call, list);
  }
  if (findings.length > 0) return { ok: false, findings };

  const states: ObservedState[] = [];
  const rows: ObservedRow[] = [];
  add(adapter.alpha.state(adapter.production.init()));
  for (let id = 0; id < keys.length; id += 1) {
    if (keys.length > adapter.maxStates) {
      findings.push(`more than ${adapter.maxStates} abstract states are reachable: bound the abstraction more tightly, or raise maxStates within what Lean can check`);
      return { ok: false, findings };
    }
    const abstract = abstracts[id] as Abstract;
    const key = keys[id] as string;
    const records = adapter.gamma.state(abstract);
    if (records.length === 0) {
      findings.push(`γ gives no production record for the abstract state ${id} ${key}`);
      continue;
    }
    const views: Record<string, ViewValue> = {};
    records.forEach((record, index) => {
      const back = stableStringify(adapter.alpha.state(record));
      if (back !== key) findings.push(`γ is not a right inverse of α: record ${index} of γ(${key}) has α ${back}`);
      for (const name of viewNames) {
        const value = (adapter.views[name] as ViewSpec<P>).of(record);
        if (index === 0) views[name] = value;
        else if (views[name] !== value) findings.push(`the abstraction hides state that the view ${name} reads: on the abstract state ${id} ${key} it is ${JSON.stringify(views[name])} for record 0 and ${JSON.stringify(value)} for record ${index}`);
      }
    });
    states.push({ id, abstract, views, concretizations: records.length });
    for (const call of adapter.calls) {
      const outcomes: { outcome: Outcome; where: string }[] = [];
      records.forEach((record, r) => {
        (messages.get(call) ?? []).forEach((message, m) => {
          const where = `record ${r} with message ${m}`;
          const first = run(record, message);
          const second = run(record, message);
          if (stableStringify(first) !== stableStringify(second)) findings.push(`production's step is not deterministic on the abstract state ${id} with the call ${call} (${where})`);
          const outcome: Outcome = "error" in first ? { kind: "throws", error: first.error } : { kind: "step", next: stableStringify(adapter.alpha.state(first.record)), response: adapter.alpha.response(first.response) };
          outcomes.push({ outcome, where });
        });
      });
      const base = outcomes[0];
      if (base === undefined) continue;
      const other = outcomes.find((entry) => !sameOutcome(entry.outcome, base.outcome));
      if (other !== undefined) {
        findings.push(`the abstraction hides state that production's step reads: on the abstract state ${id} ${key} with the call ${call}, ${base.where} ${describe(base.outcome)} and ${other.where} ${describe(other.outcome)}`);
        continue;
      }
      if (base.outcome.kind === "throws") rows.push({ state: id, call, throws: base.outcome.error });
      else rows.push({ state: id, call, next: add(JSON.parse(base.outcome.next) as Abstract), response: base.outcome.response });
    }
  }
  if (findings.length > 0) return { ok: false, findings };

  // The table, as the traces will read it.
  const table = new Map<string, ObservedRow>();
  for (const row of rows) table.set(`${row.state} ${row.call}`, row);
  const traces: ObservedTrace[] = [];
  for (const trace of adapter.traces) {
    const width = Math.max(...trace.calls.map((call) => (messages.get(call) ?? []).length), 1);
    let recorded: ObservedTrace | null = null;
    for (let j = 0; j < width; j += 1) {
      let record = adapter.production.init();
      let state = 0;
      const responses: string[] = [];
      const visited: number[] = [];
      for (const [step, call] of trace.calls.entries()) {
        const list = messages.get(call);
        if (list === undefined) {
          findings.push(`trace ${trace.source}: ${call} is not a call`);
          break;
        }
        const result = run(record, list[j % list.length] as Q);
        const row = table.get(`${state} ${call}`);
        if ("error" in result || row === undefined || "throws" in row) {
          findings.push(`trace ${trace.source}, message index ${j}, step ${step}: production threw or the table has no step there`);
          break;
        }
        const reached = idOf.get(stableStringify(adapter.alpha.state(result.record)));
        const response = adapter.alpha.response(result.response);
        if (reached !== row.next || response !== row.response) {
          findings.push(`the abstraction hides state along a real history: trace ${trace.source}, message index ${j}, step ${step} (${call}): production reached ${reached ?? "a state outside the table"} and answered ${response}, the table says ${row.next} and ${row.response}`);
          break;
        }
        record = result.record;
        state = row.next;
        responses.push(response);
        visited.push(state);
      }
      if (j === 0 && responses.length === trace.calls.length) recorded = { source: trace.source, calls: [...trace.calls], responses, states: visited };
    }
    if (recorded !== null) traces.push(recorded);
  }
  if (findings.length > 0) return { ok: false, findings };

  // Every history of up to historyDepth calls, from production's real initial record, once per
  // message index. Production's real record carries what α hides (counters, ids), so a decision
  // that reads it shows up here as a step the table does not give.
  const width = Math.max(...adapter.calls.map((call) => (messages.get(call) ?? []).length), 1);
  let planned = 0;
  for (let length = 1, sequences = 1; length <= depth && planned <= MAX_HISTORY_RUNS; length += 1) {
    sequences *= adapter.calls.length;
    planned += sequences * width;
  }
  if (planned > MAX_HISTORY_RUNS) {
    findings.push(`every history of up to ${depth} calls is more than ${MAX_HISTORY_RUNS} production steps with ${adapter.calls.length} calls and ${width} messages each: lower historyDepth in the adapter, which the person approves again`);
    return { ok: false, findings };
  }
  let runs = 0;
  const explore = (record: P, state: number, path: readonly string[], j: number): void => {
    if (findings.length > 0 || path.length >= depth) return;
    for (const call of adapter.calls) {
      const list = messages.get(call) ?? [];
      const result = run(record, list[j % list.length] as Q);
      const row = table.get(`${state} ${call}`);
      const here = [...path, call];
      runs += 1;
      if (row === undefined) return;
      if ("throws" in row || "error" in result) {
        if ("throws" in row && "error" in result && row.throws === result.error) continue;
        findings.push(`the abstraction hides state along a real history: ${here.join(", ")} (message index ${j}): production ${"error" in result ? `threw ${result.error}` : "did not throw"}, the table says ${"throws" in row ? `it throws ${row.throws}` : "it does not throw"}`);
        return;
      }
      const reached = idOf.get(stableStringify(adapter.alpha.state(result.record)));
      const response = adapter.alpha.response(result.response);
      if (reached !== row.next || response !== row.response) {
        findings.push(`the abstraction hides state along a real history: ${here.join(", ")} (message index ${j}): production reached ${reached ?? "a state outside the table"} and answered ${response}, the table says ${row.next} and ${row.response}`);
        return;
      }
      explore(result.record, row.next, here, j);
    }
  };
  for (let j = 0; j < width; j += 1) explore(adapter.production.init(), 0, [], j);
  if (findings.length > 0) return { ok: false, findings };

  const calls = adapter.calls.map((name) => ({ name, concretizations: (messages.get(name) ?? []).length }));
  const views = viewNames.map((name) => ({ name, type: (adapter.views[name] as ViewSpec<P>).type }));
  return { ok: true, calls, views, states, rows, traces, histories: { depth, runs } };
}
