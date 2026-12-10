// factory-gate: every Edit and Write is refused. The gate agent relays a verdict; one that could
// write could also make a red go away.
import { deny } from "../rulings.ts";
import type { Rule } from "../types.ts";

export const gateWritesNothing: Rule = {
  id: "gate-writes-nothing",
  about: "factory-gate: every Edit and Write is denied",
  decide: (request) => {
    if (request.role !== "factory-gate" || request.kind !== "write") return null;
    return deny("Write nothing: the gate agent repairs nothing. Relay the lines the gate printed, word for word.");
  },
};
