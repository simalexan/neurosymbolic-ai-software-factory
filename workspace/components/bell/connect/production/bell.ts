// Stand-in for the bell's production code: the decision step a real service would run for each
// message off the wire, with production's own data shape. It knows nothing of Lean.
//
// The record is what production stores per bell. `armed` is true while the bell may still ring
// (the opposite sense of the Spec's view `rung`); `pressCount` and `lastDeliveryId` are kept for
// operations and play no part in the decision. The abstraction in alpha.ts hides them.

export type BellRecord = {
  readonly bellId: string;
  readonly armed: boolean;
  readonly pressCount: number;
  readonly lastDeliveryId: string | null;
};

export type WireMessage = {
  readonly type: "BUTTON_PRESS" | "LINE_NOISE";
  readonly deliveryId: string;
};

export type BellAction = { readonly kind: "RING" } | { readonly kind: "IGNORE"; readonly reason: "noise" | "already-rang" };

export function initialRecord(bellId: string): BellRecord {
  return { bellId, armed: true, pressCount: 0, lastDeliveryId: null };
}

/** One message in, the new record and the action out. Pure: the caller stores the record and acts. */
export function handleMessage(record: BellRecord, message: WireMessage): { record: BellRecord; action: BellAction } {
  const seen = { ...record, lastDeliveryId: message.deliveryId };
  if (message.type === "LINE_NOISE") return { record: seen, action: { kind: "IGNORE", reason: "noise" } };
  const pressed = { ...seen, pressCount: record.pressCount + 1 };
  if (!record.armed) return { record: pressed, action: { kind: "IGNORE", reason: "already-rang" } };
  return { record: { ...pressed, armed: false }, action: { kind: "RING" } };
}
