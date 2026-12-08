// The guard as a PreToolUse hook: from the text on stdin to an exit code and the text to print.
//
// The protocol, as Claude Code documents it:
// - exit 0 with nothing on stdout: no decision, Claude Code's own permission rules apply;
// - exit 0 with one JSON object on stdout: `hookSpecificOutput.permissionDecision` is allow, ask or
//   deny, and `permissionDecisionReason` goes to Claude for a deny and to the person for an ask;
// - exit 2: the call is blocked and stderr is the reason;
// - any other exit: a hook error is shown and the call goes on.
import { decide } from "./decide.ts";
import { isFactoryAgent, readRequest } from "./request.ts";
import { stableStringify } from "../util/stable-json.ts";
import type { Outcome, World } from "./types.ts";

export type HookAnswer = { readonly code: 0 | 1 | 2; readonly stdout: string; readonly stderr: string };

const NAME = "factory-guard";
const SILENT: HookAnswer = { code: 0, stdout: "", stderr: "" };

export function preToolUseAnswer(outcome: Outcome): string {
  return stableStringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: outcome.decision,
      permissionDecisionReason: `${NAME} ${outcome.rule}: ${outcome.reason}`,
    },
  });
}

/**
 * What the hook answers for this stdin.
 * - Input that is not a hook input is refused (exit 2): the guard cannot tell who is calling, so it
 *   cannot rule out a factory agent.
 * - If a rule throws, a factory agent is denied; for anyone else the guard reports its own failure
 *   (exit 1) and Claude Code's permission rules decide, so a bug here cannot lock the person out.
 */
export function answerHook(stdin: string, world: World): HookAnswer {
  let payload: unknown;
  try {
    payload = JSON.parse(stdin);
  } catch {
    return { code: 2, stdout: "", stderr: `${NAME}: the hook input is not JSON, so this tool call is refused. Send the call again; if it is refused again, tell the person that the guard hook is not getting its input.\n` };
  }
  const read = readRequest(payload);
  if (read.kind === "unreadable") {
    return { code: 2, stdout: "", stderr: `${NAME}: ${read.why}, so this tool call is refused. Send the call again; if it is refused again, tell the person that the guard hook is not getting its input.\n` };
  }
  if (read.kind === "not-guarded") return SILENT;
  try {
    const outcome = decide(read.request, world);
    return outcome === null ? SILENT : { code: 0, stdout: preToolUseAnswer(outcome), stderr: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isFactoryAgent(read.request.role)) {
      return { code: 0, stdout: preToolUseAnswer({ rule: "guard-failed", decision: "deny", reason: `Stop and report this in your answer: the guard failed on this call (${message}). Do not try the call another way.` }), stderr: "" };
    }
    return { code: 1, stdout: "", stderr: `${NAME}: the guard failed and says nothing about this call (${message})\n` };
  }
}
