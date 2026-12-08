// The search tool's copy of the machine in ../Model.lean: the bell's two rules and the wire's
// promise, each of which can be switched off. It is a second copy of the step, in TypeScript, and
// it is never trusted: Lean checks every row and every trace against the step of Model.lean.
// `genuine` holds up no answer, because neither question asks about the button. That is left in
// on purpose: the report lists it as a finding for the person.
import { canonicalKey, defineModel, leanRecord } from "../../../.claude/factory/src/evidence/model.ts";

export type State = { readonly memory: boolean; readonly rings: number; readonly arrived: boolean; readonly pressed: boolean };
export type Event = "press" | "noise" | "forged";

/** Hands one call to the bell. Rings are counted up to two, as in Model.lean. */
function deliver(s: State, isPress: boolean, off: ReadonlySet<string>): State {
  const rings = (off.has("pressOnly") || isPress) && (off.has("dedupe") || !s.memory);
  return {
    memory: rings ? true : s.memory,
    rings: rings && s.rings < 2 ? s.rings + 1 : s.rings,
    arrived: s.arrived || isPress,
    pressed: s.pressed,
  };
}

export default defineModel<State, Event>({
  switches: ["dedupe", "pressOnly", "genuine"],
  events: ["press", "noise", "forged"],
  init: { memory: false, rings: 0, arrived: false, pressed: false },
  step: (s, e, off) => {
    if (e === "press") return deliver({ ...s, pressed: true }, true, off);
    if (e === "noise") return deliver(s, false, off);
    return off.has("genuine") ? deliver(s, true, off) : s;
  },
  bad: {
    Q1: (s) => s.rings >= 2,
    Q2: (s) => s.rings >= 1 && !s.arrived,
  },
  key: canonicalKey,
  leanState: (s) => leanRecord({ memory: s.memory, rings: s.rings, arrived: s.arrived, pressed: s.pressed }),
  leanEvent: (e) => `Model.Event.${e}`,
});
