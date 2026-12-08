// The trust list of a component: the `Assumption:` lines of Spec.lean with the declarations they
// sit above, and its `Bound:` lines.
//
// WHAT IT IS: the lines the Spec marks. WHAT IT IS NOT: a proof that the goals assume nothing
// else. A hypothesis of a goal that carries no `Assumption:` line is still assumed, and is not on
// this list; finding one is the work of the reader and the breaker at step 4. The declaration
// names are what the text of Spec.lean suggests, not what Lean compiled.
import { fail, ok, type Result } from "../component/result.ts";
import type { SpecLine } from "../spec/parse-spec.ts";
import { readSpec, SPEC_FILE } from "../spec/read-spec.ts";

export type TrustList = { assumptions: SpecLine[]; bounds: SpecLine[] };

/** The trust list of the component in `dir`, in the order of Spec.lean, or Spec.lean's problems. */
export function readTrustList(dir: string): Result<TrustList> {
  const spec = readSpec(dir);
  if (!spec.ok) return fail(spec.problems);
  return ok({ assumptions: spec.value.assumptions, bounds: spec.value.bounds });
}

function line(kind: "assumption" | "bound", entry: SpecLine): string {
  return `${kind} ${entry.declaration ?? "(no declaration)"} (${SPEC_FILE} line ${entry.line}): ${entry.sentence}`;
}

/** One line per assumption, then one per bound: `<kind> <declaration> (Spec.lean line N): <sentence>`. */
export function trustListLines(list: TrustList): string[] {
  return [...list.assumptions.map((entry) => line("assumption", entry)), ...list.bounds.map((entry) => line("bound", entry))];
}
