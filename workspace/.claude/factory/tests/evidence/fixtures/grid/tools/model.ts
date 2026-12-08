// The search tool's copy of the machine in ../Model.lean: a marker on a 70 by 70 grid. With 4,900
// states and two events it is past the size where a "no" certificate is written in chunks.
import { defineModel, leanRecord } from "../../../../../src/evidence/model.ts";

export type State = { readonly x: number; readonly y: number };
export type Event = "right" | "up";

export const SIDE = 70;
const wrap = (n: number): number => (n + 1 < SIDE ? n + 1 : 0);

export default defineModel<State, Event>({
  switches: [],
  events: ["right", "up"],
  init: { x: 0, y: 0 },
  step: (s, e) => (e === "right" ? { ...s, x: wrap(s.x) } : { ...s, y: wrap(s.y) }),
  bad: { Q1: (s) => s.x >= SIDE || s.y >= SIDE },
  key: (s) => `${s.x},${s.y}`,
  leanState: (s) => leanRecord({ x: s.x, y: s.y }),
  leanEvent: (e) => `Model.Event.${e}`,
});
