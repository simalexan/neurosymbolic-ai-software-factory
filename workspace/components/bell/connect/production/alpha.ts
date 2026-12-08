// The bell's abstraction: how production's data is read as the Spec's terms (α) and how the Spec's
// terms are made into production data (γ). A person approves this file by its SHA-256; the harness
// writes that hash into connect/observed.json as production.alpha, and the connect gate compares it
// with the approved one. Production's step is imported from production, never copied.
import { defineAdapter } from "../../../../.claude/factory/src/observe/observe.ts";
import { handleMessage, initialRecord, type BellAction, type BellRecord, type WireMessage } from "./bell.ts";

const BELL = "bell-1";

export default defineAdapter<BellRecord, WireMessage, BellAction>({
  component: "bell",
  production: {
    init: () => initialRecord(BELL),
    step: (record, message) => {
      const { record: next, action } = handleMessage(record, message);
      return { record: next, response: action };
    },
  },
  alpha: {
    // The Spec's handler only needs to know whether the bell has rung. The count of presses and
    // the last delivery id are hidden: a claim that the decision does not read them, tested below.
    state: (record) => ({ rung: !record.armed }),
    response: (action) => (action.kind === "RING" ? "ring" : "silent"),
  },
  gamma: {
    // Two records per abstract state, differing in what α hides.
    state: (abstract) =>
      abstract["rung"] === true
        ? [
            { bellId: BELL, armed: false, pressCount: 1, lastDeliveryId: "d1" },
            { bellId: BELL, armed: false, pressCount: 4, lastDeliveryId: "n7" },
          ]
        : [
            { bellId: BELL, armed: true, pressCount: 0, lastDeliveryId: null },
            { bellId: BELL, armed: true, pressCount: 0, lastDeliveryId: "n3" },
          ],
    // A press is a press whatever its delivery id; the wire may repeat one id or bring another.
    call: (call) =>
      call === "press"
        ? [
            { type: "BUTTON_PRESS", deliveryId: "d1" },
            { type: "BUTTON_PRESS", deliveryId: "d2" },
          ]
        : [{ type: "LINE_NOISE", deliveryId: "n1" }],
  },
  calls: ["press", "noise"],
  views: { rung: { type: "bool", of: (record) => !record.armed } },
  // Histories Lean already produced: the witnesses that break a goal for a wrong version, and the
  // "yes" traces of the certificates, with the model's events read as calls.
  traces: [
    { source: "Wrong.noDedupe_breaks_goal1", calls: ["press", "press"] },
    { source: "Wrong.ringsOnNoise_breaks_goal2", calls: ["noise"] },
    { source: "Certs.Q1_dedupe.answer_yes", calls: ["press", "press"] },
    { source: "Certs.Q2_pressOnly.answer_yes", calls: ["noise"] },
  ],
  // Every history of up to six calls, from production's own initial record.
  historyDepth: 6,
  maxStates: 1000,
});
