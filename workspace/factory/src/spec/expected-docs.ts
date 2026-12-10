// What the text of Spec.lean promises about the compiled Spec: for each keyword line, the constant
// it sits above and the doc string Lean stores for that constant.
//
// The text parser can be fooled (a keyword line inside a commented-out block reads like a real
// one). The compiled doc string cannot be fooled that way. So a gate asks its auditor for the doc
// string of every constant listed here and requires each to equal `doc` exactly. On a Spec that
// follows the grammar the two agree line for line (tests/lean/component/spec-docs.test.ts).
import { compareCodeUnits } from "../util/paths.ts";
import type { ParsedSpec, SpecLine } from "./parse-spec.ts";

export type ExpectedDoc = {
  /** The full constant name, for example "Spec.Goal1" or "Spec.World.genuine". */
  constant: string;
  /** The doc string Lean stores for a one-line doc comment: the text between the delimiters, trimmed. */
  doc: string;
};

/** One entry per keyword line that has a declaration below it, sorted by constant. */
export function expectedDocs(spec: ParsedSpec): ExpectedDoc[] {
  const entries: ExpectedDoc[] = [];
  const add = (lines: readonly SpecLine[], keyword: (line: SpecLine) => string): void => {
    for (const line of lines) {
      if (line.declaration !== null) entries.push({ constant: line.declaration, doc: `${keyword(line)}: ${line.sentence}` });
    }
  };
  add(spec.goals, (line) => `Goal ${line.number}`);
  add(spec.subGoals, (line) => `Sub-goal ${line.number}`);
  add(spec.assumptions, () => "Assumption");
  add(spec.bounds, () => "Bound");
  return entries.sort((a, b) => compareCodeUnits(a.constant, b.constant));
}
