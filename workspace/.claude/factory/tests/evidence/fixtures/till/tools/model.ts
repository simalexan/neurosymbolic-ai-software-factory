// The search tool's copy of the machine in ../Model.lean: a till that takes coins. Its events
// carry a value and its state has an optional field, so neither prints as a bare name.
import { canonicalKey, defineModel } from "../../../../../src/evidence/model.ts";

export type State = { readonly total: number; readonly last: number | null };
export type Event = { readonly pay: number } | "empty";

export default defineModel<State, Event>({
  switches: ["cap"],
  events: [{ pay: 1 }, { pay: 2 }, "empty"],
  init: { total: 0, last: null },
  step: (s, e, off) => {
    if (e === "empty") return { total: 0, last: null };
    if (!off.has("cap") && s.total + e.pay > 5) return s;
    return { total: Math.min(s.total + e.pay, 7), last: e.pay };
  },
  bad: {
    Q1: (s) => s.total > 5,
    Q2: (s) => s.total === 5,
  },
  key: canonicalKey,
  leanState: (s) => `{ total := ${s.total}, last := ${s.last === null ? "none" : `some ${s.last}`} }`,
  // An event with a value is an application, so it goes in brackets: it is printed as one argument.
  leanEvent: (e) => (e === "empty" ? "Model.Event.empty" : `(Model.Event.pay ${e.pay})`),
});
