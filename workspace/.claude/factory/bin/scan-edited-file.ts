// The scan hook: a Claude Code PostToolUse hook for Edit, MultiEdit and Write. When the edited
// file is a `.lean` file inside components/, it runs the scan on it and blocks with the findings,
// so a banned construct is named the moment it is written. Every other edit passes untouched.
// Usage: node .claude/factory/bin/scan-edited-file.ts [--workspace <dir>]   (the hook input on stdin)
//   --workspace is for the tests. Without it the workspace is the one this file sits in.
// Exit: 0 always when the input was read (a block is one JSON object on stdout);
//       1 the input is not JSON; 2 usage error.
//
// The scan is the first, cheapest layer. A verdict rests on the gate's audit and kernel re-check.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { editedLeanFile } from "../src/guard/edited-lean-file.ts";
import { defaultWorkspace } from "../src/guard/world.ts";
import { scanLean } from "../src/scan/scan-lean.ts";
import { stableStringify } from "../src/util/stable-json.ts";
import { formatFinding, readSource } from "./scan.ts";

const USAGE = "usage: scan-edited-file.ts [--workspace <dir>]   (the hook input on stdin)\n";
const NAME = "factory-scan";
/** Enough to act on; the rest is one `scan.ts` call away. */
const MAX_FINDINGS = 25;
const LAYER = "The scan is the first, cheapest layer: a verdict rests on the gate's audit and kernel re-check.";

export type Block = { readonly decision: "block"; readonly reason: string };

/** What the hook answers for this input: a block with the findings, or null when there is nothing to say. */
export function scanEdit(payload: unknown, workspace: string): Block | null {
  const file = editedLeanFile(payload, join(workspace, "components"));
  if (file === null || !existsSync(file.path)) return null;
  const source = readSource(file.path);
  if (source === null) {
    return { decision: "block", reason: `${NAME}: \`${file.shown}\` cannot be read as UTF-8 text, and Lean reads nothing else. Write the file again as plain UTF-8.` };
  }
  const findings = scanLean(source, file.fileClass);
  if (findings.length === 0) return null;
  const lines = findings.slice(0, MAX_FINDINGS).map((finding) => formatFinding(file.shown, finding));
  if (findings.length > MAX_FINDINGS) lines.push(`… and ${findings.length - MAX_FINDINGS} more: run \`node .claude/factory/bin/scan.ts ${file.shown}\` for all of them.`);
  const count = findings.length === 1 ? "1 construct" : `${findings.length} constructs`;
  return {
    decision: "block",
    reason: `${NAME}: the scan refuses ${count} in \`${file.shown}\` (scanned as a ${file.fileClass} file). Remove each one; do not reword around it.\n\n${lines.join("\n")}\n\n${LAYER}`,
  };
}

export function run(argv: readonly string[], stdin: string): { code: number; stdout: string; stderr: string } {
  const dir = argv[1];
  const workspace = argv.length === 0 ? defaultWorkspace() : argv.length === 2 && argv[0] === "--workspace" && dir !== undefined && dir !== "" ? dir : null;
  if (workspace === null) return { code: 2, stdout: "", stderr: USAGE };
  let payload: unknown;
  try {
    payload = JSON.parse(stdin);
  } catch {
    return { code: 1, stdout: "", stderr: `${NAME}: the hook input is not JSON; nothing was scanned\n` };
  }
  const block = scanEdit(payload, workspace);
  return { code: 0, stdout: block === null ? "" : stableStringify(block), stderr: "" };
}

function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv, readStdin());
  if (outcome.stderr !== "") process.stderr.write(outcome.stderr);
  if (outcome.stdout !== "") process.stdout.write(`${outcome.stdout}\n`);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
