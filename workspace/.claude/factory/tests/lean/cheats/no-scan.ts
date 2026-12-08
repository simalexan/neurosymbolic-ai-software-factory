// Test-only. Loaded with `node --import` in front of bin/gate.ts by the cheat suite, and by
// nothing else: it swaps the scan module for scan-nothing.ts, so that the gate goes on to
// compile and audit a file its scan would have refused. Every other module is the gate's own.
//
// Why it exists: the gate compiles nothing the scan refused, so a full gate run on a cheat the
// scan stops ends at `scan` and says nothing about the build, the audit or the kernel re-check.
// The suite runs such a cheat a second time through this to learn which later check would stop
// it, and to show the cases where none would.
//
// The gate itself has no switch that does this, and must not get one.
import { registerHooks } from "node:module";

const SCAN_MODULE = "/src/scan/scan-lean.ts";
const NOTHING = new URL("./scan-nothing.ts", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    return resolved.url.endsWith(SCAN_MODULE) ? { ...resolved, url: NOTHING } : resolved;
  },
});
