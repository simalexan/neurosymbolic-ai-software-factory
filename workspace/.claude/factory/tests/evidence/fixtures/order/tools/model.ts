// The search tool's copy of the machine in ../Model.lean: a handler for payment calls with three
// rules. Removing `signature` or `dedupe` changes an answer; `paidFirst` holds up nothing, because
// the handler marks an order paid before it asks whether it is.
import { canonicalKey, defineModel, leanRecord } from "../../../../../src/evidence/model.ts";

export type State = { readonly genuine: boolean; readonly marked: boolean; readonly fulfilled: number; readonly seen: boolean; readonly calls: number };
export type Event = "success" | "forged";

const bump = (limit: number, n: number): number => (n < limit ? n + 1 : n);
const count = (s: State): State => ({ ...s, calls: bump(3, s.calls) });

function handle(s: State, off: ReadonlySet<string>): State {
  if (!off.has("dedupe") && s.seen) return s;
  const marked: State = { ...s, marked: true, seen: true };
  if (!off.has("paidFirst") && !marked.marked) return marked;
  return { ...marked, fulfilled: bump(2, marked.fulfilled) };
}

export default defineModel<State, Event>({
  switches: ["signature", "dedupe", "paidFirst"],
  events: ["success", "forged"],
  init: { genuine: false, marked: false, fulfilled: 0, seen: false, calls: 0 },
  step: (s, e, off) => {
    if (e === "success") return handle(count({ ...s, genuine: true }), off);
    return off.has("signature") ? handle(count(s), off) : count(s);
  },
  bad: {
    Q1: (s) => s.fulfilled >= 2,
    Q2: (s) => s.marked && !s.genuine,
    Q3: (s) => s.genuine && s.fulfilled >= 1,
  },
  key: canonicalKey,
  leanState: (s) => leanRecord({ genuine: s.genuine, marked: s.marked, fulfilled: s.fulfilled, seen: s.seen, calls: s.calls }),
  leanEvent: (e) => `Model.Event.${e}`,
});
