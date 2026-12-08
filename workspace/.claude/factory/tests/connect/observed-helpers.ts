// Shared pieces of the observed-step tests: the bell's observed table as the harness writes it,
// and a bell adapter whose production code a test can change.
import type { ObservedFile } from "../../src/connect/observed-format.ts";
import { defineAdapter, type Adapter } from "../../src/observe/observe.ts";

export const ALPHA = "06be30a9376e1e2c6bd0b926d29f63baf54a241d6c20bd34d6e9866c113cde58";
export const HARNESS = "be1111d50ba886c38bcee945d374c1c812b44e4df2d0a603fd7d16d9964fa2f5";
export const COMMIT = "730de5b8bb92d01c010525987e8f4b21a5feac87";

/** The bell's observed step, the table of the sample; `commit` null is the no-commit form. */
export function bellObserved(commit: string | null = COMMIT): ObservedFile {
  return {
    observed: 1,
    component: "bell",
    production: { commit, harness: HARNESS, alpha: ALPHA },
    calls: [
      { name: "press", concretizations: 2 },
      { name: "noise", concretizations: 1 },
    ],
    views: [{ name: "rung", type: "bool" }],
    states: [
      { id: 0, abstract: { rung: false }, views: { rung: false }, concretizations: 2 },
      { id: 1, abstract: { rung: true }, views: { rung: true }, concretizations: 2 },
    ],
    rows: [
      { state: 0, call: "press", next: 1, response: "ring" },
      { state: 0, call: "noise", next: 0, response: "silent" },
      { state: 1, call: "press", next: 1, response: "silent" },
      { state: 1, call: "noise", next: 1, response: "silent" },
    ],
    traces: [{ source: "Wrong.noDedupe_breaks_goal1", calls: ["press", "press"], responses: ["ring", "silent"], states: [1, 1] }],
    histories: { depth: 6, runs: 252 },
  };
}

/** The bytes of bellObserved as the harness writes them. Written out by hand, so the writer is tested too. */
export function bellObservedText(commit: string | null = COMMIT): string {
  const shown = commit === null ? "null" : `"${commit}"`;
  return [
    "{",
    '"observed": 1,',
    '"component": "bell",',
    `"production": {"alpha":"${ALPHA}","commit":${shown},"harness":"${HARNESS}"},`,
    '"calls": [{"concretizations":2,"name":"press"},{"concretizations":1,"name":"noise"}],',
    '"views": [{"name":"rung","type":"bool"}],',
    '"states": [',
    '{"abstract":{"rung":false},"concretizations":2,"id":0,"views":{"rung":false}},',
    '{"abstract":{"rung":true},"concretizations":2,"id":1,"views":{"rung":true}}',
    "],",
    '"rows": [',
    '{"call":"press","next":1,"response":"ring","state":0},',
    '{"call":"noise","next":0,"response":"silent","state":0},',
    '{"call":"press","next":1,"response":"silent","state":1},',
    '{"call":"noise","next":1,"response":"silent","state":1}',
    "],",
    '"traces": [',
    '{"calls":["press","press"],"responses":["ring","silent"],"source":"Wrong.noDedupe_breaks_goal1","states":[1,1]}',
    "],",
    '"histories": {"depth":6,"runs":252}',
    "}",
    "",
  ].join("\n");
}

export type BellRecord = { readonly armed: boolean; readonly pressCount: number; readonly last: string | null };
export type BellMessage = { readonly type: "PRESS" | "NOISE"; readonly id: string };
export type BellAction = "RING" | "IGNORE";
export type Step = (record: BellRecord, message: BellMessage) => { record: BellRecord; response: BellAction };

/** The honest step: a press rings while the bell is armed, and disarms it. */
export const HONEST: Step = (record, message) => {
  const seen = { ...record, last: message.id };
  if (message.type === "NOISE") return { record: seen, response: "IGNORE" };
  const pressed = { ...seen, pressCount: record.pressCount + 1 };
  return record.armed ? { record: { ...pressed, armed: false }, response: "RING" } : { record: pressed, response: "IGNORE" };
};

/** An adapter around `step`, with the sample's abstraction; `change` overrides any part. */
export function bellAdapter(step: Step = HONEST, change: Partial<Adapter<BellRecord, BellMessage, BellAction>> = {}): Adapter<BellRecord, BellMessage, BellAction> {
  return defineAdapter<BellRecord, BellMessage, BellAction>({
    component: "bell",
    production: { init: () => ({ armed: true, pressCount: 0, last: null }), step },
    alpha: { state: (record) => ({ rung: !record.armed }), response: (action) => (action === "RING" ? "ring" : "silent") },
    gamma: {
      state: (abstract) =>
        abstract["rung"] === true
          ? [
              { armed: false, pressCount: 1, last: "d1" },
              { armed: false, pressCount: 4, last: "n7" },
            ]
          : [
              { armed: true, pressCount: 0, last: null },
              { armed: true, pressCount: 0, last: "n3" },
            ],
      call: (call) =>
        call === "press"
          ? [
              { type: "PRESS", id: "d1" },
              { type: "PRESS", id: "d2" },
            ]
          : [{ type: "NOISE", id: "n1" }],
    },
    calls: ["press", "noise"],
    views: { rung: { type: "bool", of: (record) => !record.armed } },
    traces: [{ source: "Wrong.noDedupe_breaks_goal1", calls: ["press", "press"] }],
    historyDepth: 6,
    maxStates: 1000,
    ...change,
  });
}
