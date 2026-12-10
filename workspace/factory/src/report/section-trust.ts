// The trust list as the report shows it: every `Assumption:` line of Spec.lean, where it is
// declared and whether a contract test file exists for it; then the `Bound:` lines of Spec.lean.
// "Exists" is all a file listing can show. Whether a contract test passed is not in any file here.
import { SPEC_FILE } from "../spec/read-spec.ts";
import { code, listOf } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

function declared(declaration: string | null, line: number): string {
  return `${declaration === null ? "" : `${code(declaration)}, `}${SPEC_FILE} line ${line}`;
}

export function trustListSection(report: ReportFacts): string[] {
  const lines = ["## Trust list", ""];
  if (!report.spec.ok || report.contracts === null) return [...lines, `The trust list cannot be read: ${code(SPEC_FILE)} has problems (see the problems section).`];
  const { assumptions } = report.contracts;
  const bounds = report.spec.value.bounds;

  if (assumptions.length === 0) {
    lines.push(`${code(SPEC_FILE)} has no ${code("Assumption:")} line: the goals name no promise of the outside world.`);
  } else {
    lines.push(
      "Every proof above rests on these assumptions about the outside world. Lean does not check them. A contract test checks one against the real service (step 14); this list shows whether a test file exists, never whether a test passed.",
      "",
    );
    for (const entry of assumptions) {
      lines.push(`- ${code(entry.sentence)}`);
      lines.push(`  - Declared at ${declared(entry.declaration, entry.line)}.`);
      lines.push(entry.tests.length === 0 ? "  - Contract test: none." : `  - Contract test ${entry.tests.length === 1 ? "file" : "files"}: ${listOf(entry.tests.map(code))}.`);
    }
  }
  lines.push("");
  if (bounds.length === 0) {
    lines.push(`${code(SPEC_FILE)} has no ${code("Bound:")} line.`);
  } else {
    lines.push(`Bounds written in ${code(SPEC_FILE)}. Each limits what the goals speak about:`, "");
    for (const entry of bounds) lines.push(`- ${code(entry.sentence)} (${declared(entry.declaration, entry.line)})`);
  }
  return lines;
}
