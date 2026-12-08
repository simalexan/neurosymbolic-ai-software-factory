// Which scan class a component's Lean file has, by the kit's fixed layout. One function, so the
// gate, the edit hook and the command line cannot disagree about it.
//
// The class is decided by the file's place and by nothing else. What factory.json freezes does
// not change it: a frozen Impl.lean is still code a writer wrote, it imports Spec, and it may
// declare nothing under `Spec`. Scanned as the goals file it would lose the first rule and
// escape the second.
import type { FileClass } from "./scan-lean.ts";

/**
 * `Spec.lean` is the goals file (`frozen`); `Certs/*.lean` are certificates (`generated`); every
 * other Lean file is `written`. Table.lean is generated too, but the `generated` class is cut for
 * certificates and knows no type declaration: that Table.lean is the generator's output is shown
 * by the gate's `table` check, byte for byte, and the scan holds it to the rules of a written file.
 */
export function classOfComponentFile(path: string): FileClass {
  const parts = path.replaceAll("\\", "/").split("/");
  const base = parts.at(-1) ?? "";
  // The folder first: a file named Spec.lean under Certs/ is no goals file.
  if (parts.at(-2) === "Certs") return "generated";
  if (base === "Spec.lean") return "frozen";
  return "written";
}
