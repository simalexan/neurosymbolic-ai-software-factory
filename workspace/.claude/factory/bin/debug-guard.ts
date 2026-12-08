// Shows which rule of the guard decides one tool call, and why.
// Usage: node .claude/factory/bin/debug-guard.ts [--agent <role>] [--mode <permission mode>]
//          [--cwd <dir>] [--workspace <dir>] --tool <Tool> <path or command>
//   <Tool> is Edit, MultiEdit, Write, NotebookEdit, Read, Grep, Glob or Bash. For a file tool the
//   rest is the path (for Grep and Glob the folder searched); for Bash it is the command.
//   --agent is factory-writer, factory-reader, factory-breaker or factory-gate; without it the
//   call is the main session's. --cwd is the folder the call is made in (default: the workspace).
// Exit: 0 the trace was printed; 2 usage error.
//
// The guard is a seat belt for mistakes and shortcuts. A verdict rests on the gate's hash check.
import { resolve } from "node:path";
import { explain } from "../src/guard/explain.ts";
import { GUARDED_TOOLS, readRequest } from "../src/guard/request.ts";
import { defaultWorkspace, worldAt } from "../src/guard/world.ts";

const USAGE = "usage: debug-guard.ts [--agent <role>] [--mode <permission mode>] [--cwd <dir>] [--workspace <dir>] --tool <Tool> <path or command>\n";
const NOTE = "note         The guard is a seat belt for mistakes and shortcuts. A verdict rests on the gate's hash check, not on this answer.";
const OPTIONS = new Set(["--agent", "--mode", "--cwd", "--workspace", "--tool"]);

export type DebugArgs = {
  readonly agent: string | null;
  readonly mode: string | null;
  readonly cwd: string | null;
  readonly workspace: string | null;
  readonly tool: string;
  readonly rest: string;
};

export function parseArgs(argv: readonly string[]): DebugArgs | null {
  const options = new Map<string, string>();
  let i = 0;
  // Options come first; from the first other word on, everything is the path or the command.
  for (; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === undefined || !OPTIONS.has(name)) break;
    if (value === undefined || options.has(name)) return null;
    options.set(name, value);
  }
  const tool = options.get("--tool");
  const rest = argv.slice(i).join(" ");
  if (tool === undefined || !GUARDED_TOOLS.includes(tool) || rest === "") return null;
  return { agent: options.get("--agent") ?? null, mode: options.get("--mode") ?? null, cwd: options.get("--cwd") ?? null, workspace: options.get("--workspace") ?? null, tool, rest };
}

/** The hook input this call would arrive as. */
export function payloadOf(args: DebugArgs, cwd: string): Record<string, unknown> {
  const key = args.tool === "Bash" ? "command" : args.tool === "Grep" || args.tool === "Glob" ? "path" : args.tool === "NotebookEdit" ? "notebook_path" : "file_path";
  return {
    hook_event_name: "PreToolUse",
    tool_name: args.tool,
    tool_input: { [key]: args.rest },
    cwd,
    permission_mode: args.mode ?? "default",
    ...(args.agent === null ? {} : { agent_type: args.agent }),
  };
}

export function run(argv: readonly string[], env: Readonly<Record<string, string | undefined>> = process.env): { code: number; stdout: string; stderr: string } {
  const args = parseArgs(argv);
  if (args === null) return { code: 2, stdout: "", stderr: USAGE };
  const world = worldAt(args.workspace ?? defaultWorkspace(), env);
  const read = readRequest(payloadOf(args, args.cwd === null ? world.workspace : resolve(args.cwd)));
  if (read.kind !== "request") return { code: 2, stdout: "", stderr: USAGE };
  return { code: 0, stdout: `${[...explain(read.request, world), NOTE].join("\n")}\n`, stderr: "" };
}

export function main(argv: readonly string[]): number {
  const outcome = run(argv);
  if (outcome.stderr !== "") process.stderr.write(outcome.stderr);
  if (outcome.stdout !== "") process.stdout.write(outcome.stdout);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
