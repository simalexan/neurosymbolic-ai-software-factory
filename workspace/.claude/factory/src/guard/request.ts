// Turns the hook's input into the request the rules read. Pure: no file access.
import type { GuardRequest, Role, ToolKind } from "./types.ts";

const TOOL_KINDS: Readonly<Record<string, ToolKind>> = {
  Edit: "write",
  MultiEdit: "write",
  Write: "write",
  NotebookEdit: "write",
  Read: "read",
  Grep: "read",
  Glob: "read",
  Bash: "bash",
};

/** The tools the hook must be wired to, as a matcher for settings.local.json. */
export const GUARDED_TOOLS: readonly string[] = Object.keys(TOOL_KINDS);

const FACTORY_PREFIX = "factory-";

export function roleOf(agent: string | null): Role {
  if (agent === null) return "main";
  if (agent === "factory-writer" || agent === "factory-reader" || agent === "factory-breaker" || agent === "factory-gate") return agent;
  return agent.startsWith(FACTORY_PREFIX) ? "factory-other" : "other-agent";
}

export function isFactoryAgent(role: Role): boolean {
  return role !== "main" && role !== "other-agent";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value !== "" ? value : null;
}

export type ReadRequest =
  | { readonly kind: "request"; readonly request: GuardRequest }
  /** A tool the guard has no rule for: it says nothing. */
  | { readonly kind: "not-guarded" }
  /** Not a hook input at all: the guard cannot tell who is calling. */
  | { readonly kind: "unreadable"; readonly why: string };

export function readRequest(payload: unknown): ReadRequest {
  if (!isRecord(payload)) return { kind: "unreadable", why: "the hook input is not a JSON object" };
  const tool = stringField(payload, "tool_name");
  if (tool === null) return { kind: "unreadable", why: "the hook input names no tool" };
  const kind = Object.hasOwn(TOOL_KINDS, tool) ? TOOL_KINDS[tool] : undefined;
  if (kind === undefined) return { kind: "not-guarded" };
  const agent = stringField(payload, "agent_type");
  const cwd = stringField(payload, "cwd");
  const input = payload["tool_input"];
  return {
    kind: "request",
    request: {
      tool,
      kind,
      agent,
      role: roleOf(agent),
      cwd: cwd !== null && cwd.startsWith("/") ? cwd : null,
      mode: stringField(payload, "permission_mode"),
      input: isRecord(input) ? input : {},
    },
  };
}
