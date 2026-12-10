// Runs the probe in fixtures/Audit.lean over compiled modules and says what a compiled theorem
// must look like. The probe prints terms structurally, so the comparison is on the compiled
// expression and never on source text, which namespaces and notation can make lie.
import assert from "node:assert/strict";
import { describeRun, runLeanProgram, stdoutOf } from "./hermetic.ts";
import type { BuildTree } from "./hermetic.ts";

export const ALLOWED_AXIOMS: readonly string[] = ["Classical.choice", "Quot.sound", "propext"];

export interface ConstantReport {
  readonly name: string;
  readonly found: boolean;
  readonly kind?: string;
  readonly levelParams?: readonly string[];
  readonly type?: string;
  readonly axioms?: readonly string[];
  readonly missing?: readonly string[];
}

export interface PrefixReport {
  readonly prefix: string;
  readonly modules: readonly string[];
  readonly constants: number;
  readonly axioms: readonly string[];
  readonly missing: readonly string[];
}

function probe(tree: BuildTree, modules: readonly string[], mode: "const" | "prefix", names: readonly string[]): unknown[] {
  const result = runLeanProgram(tree, "Audit.lean", [modules.join(","), mode, ...names]);
  assert.equal(result.kind === "exited" && result.status === 0, true, describeRun(result));
  return stdoutOf(result)
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as unknown);
}

/** One report per name, in the order asked. */
export function auditConstants(tree: BuildTree, modules: readonly string[], names: readonly string[]): ConstantReport[] {
  return probe(tree, modules, "const", names) as ConstantReport[];
}

/** One report per module-name prefix: every constant declared in those modules, walked for axioms. */
export function auditPrefixes(tree: BuildTree, modules: readonly string[], prefixes: readonly string[]): PrefixReport[] {
  return probe(tree, modules, "prefix", prefixes) as PrefixReport[];
}

function constant(name: string): string {
  return `(const ${name} [])`;
}

/** The compiled type of an answer: the statement applied to four constants and nothing else. */
export function answerType(statement: "Never" | "Sometimes", state: string, event: string, machine: string, bad: string): string {
  return [state, event, machine, bad].reduce((f, arg) => `(app ${f} ${constant(arg)})`, constant(`Factory.Machine.${statement}`));
}

/** A theorem with no level parameters, exactly the expected type, and no axiom outside the standard three. */
export function assertAnswer(report: ConstantReport, expectedType: string): void {
  assert.equal(report.found, true, `${report.name} is not in the compiled modules`);
  assert.equal(report.kind, "theorem", report.name);
  assert.deepEqual(report.levelParams, [], report.name);
  assert.equal(report.type, expectedType, report.name);
  assert.deepEqual(report.missing, [], report.name);
  for (const axiom of report.axioms ?? []) assert.equal(ALLOWED_AXIOMS.includes(axiom), true, `${report.name} rests on ${axiom}`);
}
