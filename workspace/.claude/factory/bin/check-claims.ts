// The claims check from the command line: no document says "verified system", and none says
// "guaranteed" outside a sentence that also says "in the model". Text inside quotation marks or
// code formatting is exempt, so a document can state this rule.
// Usage: node .claude/factory/bin/check-claims.ts <file>...
// Prints `<file>:<line>:<column>: <rule>: <message>` per finding, then `CLAIMS pass` or `CLAIMS fail`.
// Exit:  0 no finding; 1 at least one finding; 2 usage, or a file that could not be read as UTF-8 text.
//
// It reads spelling, not meaning: see src/claims/check-claims.ts for what it does not catch.
import { readFileSync } from "node:fs";
import { checkClaims, formatFinding } from "../src/claims/check-claims.ts";
import type { ExitCode } from "../src/types.ts";

const USAGE = "usage: check-claims.ts <file>...\n";

export type Outcome = { code: ExitCode; stdout: string; stderr: string };

/** The file's text, or null when it cannot be read or is not valid UTF-8. A leading byte-order mark is dropped. */
export function readDocument(path: string): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
  } catch {
    return null;
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function run(argv: readonly string[]): Outcome {
  if (argv.length === 0 || argv.some((arg) => arg.startsWith("-"))) return { code: 2, stdout: "", stderr: USAGE };
  let stdout = "";
  let stderr = "";
  let findings = 0;
  let filesWithFindings = 0;
  let unreadable = 0;
  for (const file of argv) {
    const shown = file.replaceAll("\\", "/");
    const text = readDocument(file);
    if (text === null) {
      stderr += `check-claims: cannot read ${shown} as UTF-8 text\n`;
      unreadable += 1;
      continue;
    }
    const found = checkClaims(text);
    for (const finding of found) stdout += `${formatFinding(shown, finding)}\n`;
    findings += found.length;
    if (found.length > 0) filesWithFindings += 1;
  }
  if (unreadable > 0) {
    // Not a pass and not a verdict on the claims: some of what was named was never read.
    stdout += `CLAIMS not checked (${plural(unreadable, "file")} could not be read)\n`;
    return { code: 2, stdout, stderr };
  }
  stdout += findings === 0 ? `CLAIMS pass (${plural(argv.length, "file")})\n` : `CLAIMS fail (${plural(findings, "finding")} in ${filesWithFindings} of ${plural(argv.length, "file")})\n`;
  return { code: findings === 0 ? 0 : 1, stdout, stderr };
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
