// The evidence for the machine in fixtures/Model.lean, as data. The fixture certificate files are
// what the reference writer in shapes.ts prints for it.
import type { CertRow, NoCertificate, TraceStep, YesCertificate } from "./shapes.ts";

function state(pressed: boolean, rings: number, light: boolean): string {
  return `{ pressed := ${pressed}, rings := ${rings}, light := ${light} }`;
}

/** The six reachable states of `Model.machine`, in search order, with successors for press, ring, toggle. */
export const BELL_ROWS: readonly CertRow[] = [
  { state: state(false, 0, false), succ: [1, 0, 2] },
  { state: state(true, 0, false), succ: [1, 3, 4] },
  { state: state(false, 0, true), succ: [4, 2, 0] },
  { state: state(true, 1, false), succ: [3, 3, 5] },
  { state: state(true, 0, true), succ: [4, 5, 1] },
  { state: state(true, 1, true), succ: [5, 5, 3] },
];

/** Press, ring, ring: the bell rings twice once the rule `once` is switched off. */
export const BELL_TWICE: readonly TraceStep[] = [
  { event: "Model.Event.press", state: state(true, 0, false) },
  { event: "Model.Event.ring", state: state(true, 1, false) },
  { event: "Model.Event.ring", state: state(true, 2, false) },
];

export function bellNo(question: string): NoCertificate {
  return {
    module: `Certs.${question}_all`,
    model: "Model",
    state: "Model.State",
    machine: "Model.machine",
    bad: `Model.${question}`,
    rows: BELL_ROWS,
  };
}

export const BELL_YES: YesCertificate = {
  module: "Certs.Q1_once",
  model: "Model",
  state: "Model.State",
  event: "Model.Event",
  machine: "Model.without_once",
  bad: "Model.Q1",
  steps: BELL_TWICE,
};
