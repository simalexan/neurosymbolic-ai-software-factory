// Checks the four files a person approves, before they are frozen: factory.json parses strictly,
// Spec.lean follows the comment grammar, and goals.md and world.md say word for word what the
// keyword lines of Spec.lean say. It reads text only and runs no Lean.
// Usage: node .claude/factory/bin/check-spec.ts <component> [--components-dir <dir>]
// Exit:  0 every check passed; 1 a check failed; 2 usage, or no such component.
import { lstatSync } from "node:fs";
import { readManifest } from "../src/component/manifest.ts";
import { componentDir, isComponentName } from "../src/component/workspace.ts";
import { readSpec } from "../src/spec/read-spec.ts";
import { checkSentences } from "../src/spec/sentences.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: check-spec.ts <component> [--components-dir <dir>]\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

export function parseArgs(argv: readonly string[]): { component: string; componentsDir: string | undefined } | null {
  let component: string | undefined;
  let componentsDir: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || componentsDir !== undefined) return null;
      componentsDir = value;
      i += 1;
    } else if (arg.startsWith("-") || component !== undefined) {
      return null;
    } else {
      component = arg;
    }
  }
  return component === undefined ? null : { component, componentsDir };
}

export function run(argv: readonly string[]): Outcome {
  const request = parseArgs(argv);
  if (request === null) return { code: 2, stdout: "", stderr: USAGE };
  const { component } = request;
  if (!isComponentName(component)) return { code: 2, stdout: "", stderr: `check-spec: not a component name: ${JSON.stringify(component)}\n` };
  const dir = componentDir(component, request.componentsDir);
  let isFolder = false;
  try {
    isFolder = lstatSync(dir).isDirectory();
  } catch {
    isFolder = false;
  }
  if (!isFolder) return { code: 2, stdout: "", stderr: `check-spec: no such component: ${component}\n` };

  const lines: string[] = [];
  // The sentences check repeats what the first two found; each problem is printed once, under the check that found it first.
  const printed = new Set<string>();
  let problemCount = 0;
  const report = (id: string, problems: readonly string[], passed: string): void => {
    if (problems.length === 0) {
      lines.push(`ok ${id} ${passed}`);
      return;
    }
    for (const problem of problems) {
      if (printed.has(problem)) continue;
      printed.add(problem);
      problemCount += 1;
      lines.push(`FAIL ${id} ${problem}`);
    }
  };

  const manifest = readManifest(dir);
  report(
    "manifest",
    manifest.ok ? [] : manifest.problems,
    manifest.ok ? `factory.json: ${manifest.value.goals.length} goals, ${manifest.value.bridge === null ? "no bridge" : "a bridge"}, ${manifest.value.frozen.length} frozen paths` : "",
  );

  const spec = readSpec(dir);
  report(
    "spec",
    spec.ok ? [] : spec.problems,
    spec.ok ? `Spec.lean: ${spec.value.goals.length} goals, ${spec.value.subGoals.length} sub-goals, ${spec.value.assumptions.length} assumptions, ${spec.value.bounds.length} bounds` : "",
  );

  const sentences = checkSentences(dir);
  report("sentences", sentences.problems, sentences.detail);

  lines.push(problemCount === 0 ? "CHECK-SPEC pass" : `CHECK-SPEC fail (${problemCount} ${problemCount === 1 ? "problem" : "problems"})`);
  return { code: problemCount === 0 ? 0 : 1, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" };
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
