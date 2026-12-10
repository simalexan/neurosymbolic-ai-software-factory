// The search tool's copy of the bell machine. Its Lean side is the Model.lean printed in
// lean/README.md; the tests hold what this model gives to that README's certificate files.
import { canonicalKey, defineModel, leanRecord } from "../../../../../src/evidence/model.ts";

export type State = { readonly pressed: boolean; readonly rings: number; readonly light: boolean };
export type Event = "press" | "ring" | "toggle";

export default defineModel<State, Event>({
  switches: ["once"],
  events: ["press", "ring", "toggle"],
  init: { pressed: false, rings: 0, light: false },
  step: (s, e, off) => {
    if (e === "press") return { ...s, pressed: true };
    if (e === "toggle") return { ...s, light: !s.light };
    if (s.pressed && (off.has("once") || s.rings === 0)) return { ...s, rings: s.rings < 2 ? s.rings + 1 : s.rings };
    return s;
  },
  bad: {
    Q1: (s) => s.rings >= 2,
    Q2: (s) => s.rings >= 1 && !s.pressed,
  },
  key: canonicalKey,
  leanState: (s) => leanRecord({ pressed: s.pressed, rings: s.rings, light: s.light }),
  leanEvent: (e) => `Model.Event.${e}`,
});
