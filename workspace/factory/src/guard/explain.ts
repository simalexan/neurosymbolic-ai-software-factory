// The trace behind debug-guard: which rules were passed over, which one decided, and for a shell
// command how the guard read it.
import { RULES } from "./rules.ts";
import { commandsOf, shellView } from "./shell/view.ts";
import type { GuardRequest, Rule, World } from "./types.ts";

function who(request: GuardRequest): string {
  return request.agent === null ? "the main session" : request.role === "other-agent" ? `${request.agent} (not a factory agent: the rules of the main session)` : request.agent;
}

function shellLines(request: GuardRequest, world: World): string[] {
  const view = shellView(request, world);
  const lines: string[] = [];
  if (!view.reading.ok) return [`cannot read  ${view.reading.why}`];
  for (const command of commandsOf(view)) {
    const words = [command.name, ...command.args.map((word) => (word.dynamic ? `${word.text} (computed)` : word.text))].filter((word, index) => index > 0 || word !== "").map((word) => (word === "" ? "''" : word));
    lines.push(`runs         ${words.join(" ")}${command.redirects.map((redirect) => ` ${redirect.op} ${redirect.target.text}`).join("")}`);
  }
  for (const target of view.writes.targets) lines.push(`writes       ${target.shown} (${target.by})`);
  if (view.writes.unreadable !== null) lines.push(`cannot tell  ${view.writes.unreadable}`);
  return lines;
}

/** The lines debug-guard prints. Deterministic for the same request and the same files. */
export function explain(request: GuardRequest, world: World, rules: readonly Rule[] = RULES): string[] {
  const lines = [`tool         ${request.tool}`, `who          ${who(request)}`];
  if (request.mode !== null) lines.push(`mode         ${request.mode}`);
  if (request.kind === "bash") lines.push(...shellLines(request, world));
  const passed: string[] = [];
  for (const [index, rule] of rules.entries()) {
    const ruling = rule.decide(request, world);
    if (ruling === null) {
      passed.push(rule.id);
      continue;
    }
    if (passed.length > 0) lines.push(`passed over  ${passed.join(", ")}`);
    lines.push(`decided by   ${rule.id} (rule ${index + 1} of ${rules.length})`, `the rule     ${rule.about}`, `decision     ${ruling.decision}`, `reason       ${ruling.reason}`);
    return lines;
  }
  lines.push(`passed over  ${passed.join(", ")}`, "decided by   no rule", "decision     none (Claude Code's own permission rules apply)");
  return lines;
}
