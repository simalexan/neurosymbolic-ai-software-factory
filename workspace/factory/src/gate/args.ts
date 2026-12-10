// The gate's command line. Nothing here can make a red verdict green: the options choose which
// gate runs, where the component is, how far the kernel re-check goes and what is kept afterwards.
import type { GateName } from "../types.ts";

export const USAGE = "usage: gate.ts <proof|evidence|connect> <component> [--paranoid] [--json <file>] [--components-dir <dir>] [--keep]\n";

export type GateArgs = {
  readonly gate: GateName;
  readonly component: string;
  readonly paranoid: boolean;
  readonly keep: boolean;
  readonly jsonFile: string | undefined;
  readonly componentsDir: string | undefined;
};

/** The parsed arguments, or null on anything unexpected: an unknown option, an option given twice, a missing value, a third word. */
export function parseArgs(argv: readonly string[]): GateArgs | null {
  const words: string[] = [];
  const flags = new Set<string>();
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--paranoid" || arg === "--keep") {
      if (flags.has(arg)) return null;
      flags.add(arg);
    } else if (arg === "--json" || arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || value === "" || values.has(arg)) return null;
      values.set(arg, value);
      i += 1;
    } else if (arg.startsWith("-")) {
      return null;
    } else {
      words.push(arg);
    }
  }
  const [gate, component] = words;
  if (words.length !== 2 || component === undefined || (gate !== "proof" && gate !== "evidence" && gate !== "connect")) return null;
  return {
    gate,
    component,
    paranoid: flags.has("--paranoid"),
    keep: flags.has("--keep"),
    jsonFile: values.get("--json"),
    componentsDir: values.get("--components-dir"),
  };
}
