// A small set of behaviour rows of the bell, as a freeze would hold them, for the fast tests that
// need rows and run no Lean: the record, the approval, the gate's rows check, the report. Four
// rows: per goal one it forbids and its allowed near miss, each answered by the person and agreeing
// with the hint Lean's proof would be built from. The tests in tests/lean/rows/ make real ones.
import type { FrozenRows, Hint, Row, RowsRecord } from "../../src/rows/record.ts";

const PRESS = "Spec.Call.press";
const NOISE = "Spec.Call.noise";
const RING = "Spec.Response.ring";
const SILENT = "Spec.Response.silent";

export const PRESSED = [["pressed", true]] as const;
export const NOT_PRESSED = [["pressed", false]] as const;

function row(id: number, world: Row["world"], calls: string[], answers: string[], says: "allowed" | "forbidden", lean: Hint | null): Row {
  return { id, origin: "generated", world, calls, answers, answer: { says, by: "the person", draft: false }, resolution: null, lean };
}

/** The four rows, answered and compared with Lean. */
export const BELL_ROWS: FrozenRows = {
  bound: 4,
  callType: "Spec.Call",
  responseType: "Spec.Response",
  rows: [
    row(1, PRESSED, [PRESS], [RING], "allowed", { verdict: "allowed", witness: 1 }),
    row(2, PRESSED, [PRESS], [SILENT], "forbidden", { verdict: "forbidden", goal: 1, prefix: 1, world: PRESSED }),
    row(3, NOT_PRESSED, [NOISE], [SILENT], "allowed", { verdict: "allowed", witness: 1 }),
    row(4, NOT_PRESSED, [NOISE], [RING], "forbidden", { verdict: "forbidden", goal: 2, prefix: 1, world: NOT_PRESSED }),
  ],
  witnesses: [
    {
      id: 1,
      table: [
        [0, PRESS, 1, RING],
        [0, NOISE, 0, SILENT],
        [1, PRESS, 1, SILENT],
        [1, NOISE, 1, SILENT],
      ],
      sink: [2, RING],
    },
  ],
  unrowed: [],
};

/** The same rows as a rows.json record of `component`, unanswered and without Lean's hints: what `generate` leaves. */
export function unanswered(component = "bell"): RowsRecord {
  return { factory: 1, component, ...BELL_ROWS, rows: BELL_ROWS.rows.map((entry) => ({ ...entry, answer: null, lean: null })), witnesses: [] };
}

export function asRecord(rows: FrozenRows, component = "bell"): RowsRecord {
  return { factory: 1, component, ...rows };
}

/** The ids of the audit lines a gate prints for BELL_ROWS when every theorem holds. */
export const BELL_ROW_LINES: readonly string[] = ["obligation:decides:1", "obligation:decides:2", "obligation:row:1", "obligation:row:2", "obligation:row:3", "obligation:row:4"];

/** Spec's World of the bell: what the flags of a row must be named after. */
export const BELL_WORLD_FIELDS: readonly string[] = ["calls", "pressed", "genuine"];
