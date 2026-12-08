// The guard: a Claude Code PreToolUse hook for Edit, MultiEdit, Write, NotebookEdit, Read, Grep,
// Glob and Bash. It reads the hook input on stdin and answers allow, ask or deny with a reason, or
// nothing at all, which leaves the call to Claude Code's own permission rules.
// Usage: node .claude/factory/bin/guard.ts [--workspace <dir>]      (the hook input on stdin)
//   --workspace is for the tests. Without it the workspace is the one this file sits in.
// Exit: 0 answered (the answer, if any, is one JSON object on stdout); 2 the call is refused
//       because the input is not a hook input, or the arguments are wrong; 1 the guard failed.
//
// The guard is a seat belt for mistakes and shortcuts. A verdict rests on the gate's hash check.
// To see which rule decides a call and why: node .claude/factory/bin/debug-guard.ts
import { readFileSync } from "node:fs";
import { answerHook, type HookAnswer } from "../src/guard/hook.ts";
import { defaultWorkspace, worldAt } from "../src/guard/world.ts";

const USAGE = "usage: guard.ts [--workspace <dir>]   (the hook input on stdin)\n";

/** The workspace the arguments name, undefined for the default, or null on a usage error. */
export function parseArgs(argv: readonly string[]): string | undefined | null {
  if (argv.length === 0) return undefined;
  const dir = argv[1];
  return argv.length === 2 && argv[0] === "--workspace" && dir !== undefined && dir !== "" ? dir : null;
}

export function run(argv: readonly string[], stdin: string, env: Readonly<Record<string, string | undefined>> = process.env): HookAnswer {
  const workspace = parseArgs(argv);
  if (workspace === null) return { code: 2, stdout: "", stderr: USAGE };
  return answerHook(stdin, worldAt(workspace ?? defaultWorkspace(), env));
}

function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

export function main(argv: readonly string[]): number {
  const answer = run(argv, readStdin());
  if (answer.stderr !== "") process.stderr.write(answer.stderr);
  if (answer.stdout !== "") process.stdout.write(`${answer.stdout}\n`);
  return answer.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
