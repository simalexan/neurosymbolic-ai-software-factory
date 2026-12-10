// Spec.lean of a component, read strictly and parsed. For tools that need the goal, sub-goal,
// assumption and bound sentences (the trust list, the report) and want them only from a clean file.
import { join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseSpec, type ParsedSpec } from "./parse-spec.ts";

export const SPEC_FILE = "Spec.lean";

/** The parsed Spec.lean of `dir`, or its problems, each starting with "Spec.lean". */
export function readSpec(dir: string): Result<ParsedSpec> {
  const file = readTextFile(join(dir, SPEC_FILE), SPEC_FILE);
  if (file.kind === "absent") return fail([`${SPEC_FILE} is missing`]);
  if (file.kind === "problem") return fail([file.problem]);
  const parsed = parseSpec(file.text);
  if (parsed.problems.length > 0) return fail(parsed.problems.map((problem) => `${SPEC_FILE} ${problem}`));
  return ok(parsed);
}
