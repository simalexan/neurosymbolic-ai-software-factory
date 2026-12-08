// A machine whose size is a dial, for checking the certificate shapes at 60, 500 and 2000 states.
// The step function is written twice on purpose: once here, where the search runs, and once in
// the Lean text below, where the check runs. Lean never sees this copy.
import type { CertRow, TraceStep } from "./shapes.ts";

const PHASES = ["idle", "queued", "done", "failed", "archived"] as const;
const LANES = ["a", "b", "c"] as const;
const EVENTS = ["submit", "finish", "tick", "fail", "keep", "archive"] as const;

type Phase = (typeof PHASES)[number];
type Lane = (typeof LANES)[number];
type EventName = (typeof EVENTS)[number];

interface State {
  readonly phase: Phase;
  readonly lane: Lane;
  readonly kept: boolean;
  readonly told: boolean;
  readonly tries: number;
  readonly ticks: number;
}

export interface Size {
  /** How many times a failed job may be submitted again. */
  readonly retries: number;
  /** Where the tick counter stops. */
  readonly ticks: number;
}

export interface Explored {
  /** The Lean module and namespace of the model, for example "Scale63". */
  readonly name: string;
  readonly modelSource: string;
  readonly events: number;
  /** Reachable states in the order the search met them; row 0 is the start state. */
  readonly rows: readonly CertRow[];
  readonly transitions: number;
  /** The shortest order of events to a state where `Deep` holds. */
  readonly deepTrace: readonly TraceStep[];
}

function nextLane(lane: Lane): Lane {
  return lane === "a" ? "b" : lane === "b" ? "c" : "a";
}

function step(size: Size, s: State, e: EventName): State {
  switch (e) {
    case "submit":
      if (s.phase === "idle") return { ...s, phase: "queued" };
      if (s.phase === "failed" && s.tries < size.retries) return { ...s, phase: "queued", tries: s.tries + 1, lane: nextLane(s.lane) };
      return s;
    case "finish":
      return s.phase === "queued" ? { ...s, phase: "done" } : s;
    case "tick":
      return { ...s, ticks: s.ticks < size.ticks ? s.ticks + 1 : s.ticks, told: s.phase === "idle" ? s.told : true };
    case "fail":
      return s.phase === "queued" ? { ...s, phase: "failed" } : s;
    case "keep":
      return s.phase === "done" && !s.kept ? { ...s, kept: true } : s;
    case "archive":
      return s.phase === "done" ? { ...s, phase: "archived" } : s;
  }
}

function modelSource(name: string, size: Size): string {
  return `import Factory

namespace ${name}

inductive Phase where
  | idle
  | queued
  | done
  | failed
  | archived
deriving DecidableEq

inductive Lane where
  | a
  | b
  | c
deriving DecidableEq

def Lane.next : Lane → Lane
  | .a => .b
  | .b => .c
  | .c => .a

structure State where
  phase : Phase
  lane : Lane
  kept : Bool
  told : Bool
  tries : Nat
  ticks : Nat
deriving DecidableEq

inductive Event where
  | submit
  | finish
  | tick
  | fail
  | keep
  | archive
deriving DecidableEq

def step (s : State) : Event → State
  | .submit =>
    match s.phase with
    | .idle => { s with phase := .queued }
    | .failed =>
      if s.tries < ${size.retries} then { s with phase := .queued, tries := s.tries + 1, lane := s.lane.next } else s
    | _ => s
  | .finish => if s.phase = .queued then { s with phase := .done } else s
  | .tick =>
    { s with ticks := if s.ticks < ${size.ticks} then s.ticks + 1 else s.ticks,
             told := if s.phase = .idle then s.told else true }
  | .fail => if s.phase = .queued then { s with phase := .failed } else s
  | .keep => if s.phase = .done ∧ s.kept = false then { s with kept := true } else s
  | .archive => if s.phase = .done then { s with phase := .archived } else s

def machine : Factory.Machine State Event :=
  { init := { phase := .idle, lane := .a, kept := false, told := false, tries := 0, ticks := 0 },
    step := step,
    events := [Event.submit, Event.finish, Event.tick, Event.fail, Event.keep, Event.archive] }

abbrev KeptEarly (s : State) : Prop := s.kept = true ∧ s.phase ≠ Phase.done ∧ s.phase ≠ Phase.archived

abbrev TooManyTries (s : State) : Prop := s.tries > ${size.retries}

abbrev Deep (s : State) : Prop :=
  s.phase = Phase.archived ∧ s.kept = true ∧ s.tries = ${size.retries} ∧ s.ticks = ${size.ticks}

end ${name}
`;
}

/** Breadth-first search from the start state, with the model's Lean text and the evidence for both kinds of answer. */
export function explore(name: string, size: Size): Explored {
  const term = (s: State): string =>
    `{ phase := ${name}.Phase.${s.phase}, lane := ${name}.Lane.${s.lane}, kept := ${s.kept}, told := ${s.told}, tries := ${s.tries}, ticks := ${s.ticks} }`;
  const key = (s: State): string => `${s.phase}|${s.lane}|${s.kept}|${s.told}|${s.tries}|${s.ticks}`;
  const start: State = { phase: "idle", lane: "a", kept: false, told: false, tries: 0, ticks: 0 };
  const index = new Map<string, number>([[key(start), 0]]);
  const states: State[] = [start];
  const parent: ({ from: number; event: EventName } | null)[] = [null];
  const succ: number[][] = [];
  for (let i = 0; i < states.length; i += 1) {
    const s = states[i];
    if (s === undefined) throw new Error("unreachable");
    const row: number[] = [];
    for (const e of EVENTS) {
      const t = step(size, s, e);
      let j = index.get(key(t));
      if (j === undefined) {
        j = states.length;
        index.set(key(t), j);
        states.push(t);
        parent.push({ from: i, event: e });
      }
      row.push(j);
    }
    succ.push(row);
  }
  const isDeep = (s: State): boolean => s.phase === "archived" && s.kept && s.tries === size.retries && s.ticks === size.ticks;
  const deepTrace: TraceStep[] = [];
  for (let i = states.findIndex(isDeep); i > 0; ) {
    const p = parent[i];
    const s = states[i];
    if (p === null || p === undefined || s === undefined) throw new Error("unreachable");
    deepTrace.unshift({ event: `${name}.Event.${p.event}`, state: term(s) });
    i = p.from;
  }
  return {
    name,
    modelSource: modelSource(name, size),
    events: EVENTS.length,
    rows: states.map((s, i) => ({ state: term(s), succ: succ[i] ?? [] })),
    transitions: states.length * EVENTS.length,
    deepTrace,
  };
}

/** The same rows with one successor index changed to point at another listed row. */
export function withWrongSuccessor(rows: readonly CertRow[], rowIndex: number): CertRow[] {
  return rows.map((row, i) => {
    if (i !== rowIndex) return row;
    const first = row.succ[0] ?? 0;
    return { state: row.state, succ: [(first + 1) % rows.length, ...row.succ.slice(1)] };
  });
}

/** The same rows with rows 0 and 1 exchanged, so the list no longer starts at the start state. */
export function withWrongStart(rows: readonly CertRow[]): CertRow[] {
  const swap = (i: number): number => (i === 0 ? 1 : i === 1 ? 0 : i);
  return rows.map((_, i) => {
    const row = rows[swap(i)];
    if (row === undefined) throw new Error("unreachable");
    return { state: row.state, succ: row.succ.map(swap) };
  });
}
