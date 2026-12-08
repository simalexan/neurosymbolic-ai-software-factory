// What the guard reads, what it answers and what a rule is. Types only.
//
// CLAIM. For a tool call Claude Code reports to the hook, the first rule of the ordered list that
// returns a ruling decides, and no rule returning one means the guard says nothing and Claude
// Code's own permission rules apply.
//
// WHAT IT IS NOT. The guard is a seat belt for mistakes and shortcuts. It sees only the tool calls
// Claude Code sends it, and of a shell command only its text. A verdict rests on the hash check of
// the gate, which sees a changed goal however the change was made.
import type { FactoryRole } from "../types.ts";
import type { ProtectedPaths } from "./protected-paths.ts";

export type Decision = "allow" | "ask" | "deny";

/**
 * Who made the tool call. `main` is the session the person talks to. `other-agent` is a subagent
 * that is not one of the factory's. `factory-other` is an agent whose name starts with `factory-`
 * and is none of the four known roles: it gets every rule that binds all factory agents.
 */
export type Role = FactoryRole | "factory-other" | "other-agent" | "main";

/** write: Edit, MultiEdit, Write, NotebookEdit. read: Read, Grep, Glob. bash: Bash. */
export type ToolKind = "write" | "read" | "bash";

export type GuardRequest = {
  readonly tool: string;
  readonly kind: ToolKind;
  /** `agent_type` of the hook input, or null for the main session. */
  readonly agent: string | null;
  readonly role: Role;
  /** The working directory of the call when it is an absolute path, otherwise null. */
  readonly cwd: string | null;
  /** `permission_mode` of the hook input, or null when it is absent. */
  readonly mode: string | null;
  readonly input: Readonly<Record<string, unknown>>;
};

export type Ruling = { readonly decision: Decision; readonly reason: string };

export type Rule = {
  readonly id: string;
  /** One line for debug-guard and the documentation: whom the rule binds and what it decides. */
  readonly about: string;
  readonly decide: (request: GuardRequest, world: World) => Ruling | null;
};

/** Where things are. Injected, so the tests run every rule against a workspace in a temp folder. */
export type World = {
  /** The folder that holds `components/` and `.claude/`. */
  readonly workspace: string;
  readonly components: string;
  /** `<workspace>/.claude`: the tooling, the agents, the commands and the settings. */
  readonly kit: string;
  readonly transient: string;
  /** `<transient>/readback`: the reader bundles, written only by read-back.ts. */
  readonly readback: string;
  /** `<transient>/breaker`: the breaker's scratch folders. */
  readonly breaker: string;
  readonly home: string;
  /** The frozen files and the records of every component. Read from disk once per hook run. */
  readonly protectedPaths: () => ProtectedPaths;
};

export type Outcome = { readonly rule: string; readonly decision: Decision; readonly reason: string };
