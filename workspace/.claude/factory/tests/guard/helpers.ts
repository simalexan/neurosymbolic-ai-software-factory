// Shared by the guard tests: a workspace in a temp folder with one frozen component (`bell`) and
// one that is not (`draft`), a transient directory beside it, and short ways to ask the guard.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { REQUIRED_FROZEN } from "../../src/component/manifest.ts";
import { hashFrozenFiles, renderFrozen } from "../../src/frozen/frozen-file.ts";
import { decide } from "../../src/guard/decide.ts";
import { readRequest } from "../../src/guard/request.ts";
import type { GuardRequest, Outcome, World } from "../../src/guard/types.ts";
import { worldAt } from "../../src/guard/world.ts";

export type Fixture = {
  readonly root: string;
  readonly workspace: string;
  readonly transient: string;
  readonly world: World;
  /** components/bell: frozen. */
  readonly bell: string;
  /** components/draft: not frozen. */
  readonly draft: string;
  readonly env: Record<string, string>;
};

export function writeFiles(dir: string, files: Readonly<Record<string, string>>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}

const GOAL_FILES: Readonly<Record<string, string>> = {
  "goals.md": "1. The bell rings at most once.\n",
  "world.md": "- the wire delivers calls in any order.\n",
  "factory.json": "{}\n",
  "Spec.lean": "namespace Spec\nend Spec\n",
  "Impl.lean": "import Spec\n\ndef Impl.answer : Nat := 1\n",
  "wrong.json": '{"wrong":[]}\n',
};

/** Freezes the four goal files of a component folder the way freeze.ts records them. */
export function freeze(dir: string): void {
  const hashed = hashFrozenFiles(dir, REQUIRED_FROZEN);
  if (!hashed.ok) throw new Error(hashed.problems.join("; "));
  writeFileSync(join(dir, "frozen.sha256"), renderFrozen(hashed.value));
  writeFileSync(join(dir, "approval.json"), '{"approvedBy":"a person"}\n');
}

/** Runs `body` with a fresh workspace and removes it afterwards, also when the body throws. */
export function withWorkspace<T>(body: (fixture: Fixture) => T): T {
  // realpath: on a Mac the temp folder sits behind a symlink, and these tests are about symlinks.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-guard-")));
  try {
    const workspace = join(root, "ws");
    const transient = join(root, "transient");
    const bell = join(workspace, "components", "bell");
    const draft = join(workspace, "components", "draft");
    writeFiles(bell, GOAL_FILES);
    writeFiles(draft, GOAL_FILES);
    freeze(bell);
    writeFiles(workspace, { ".claude/settings.local.json": "{}\n", ".claude/factory/bin/freeze.ts": "", "makefile": "" });
    writeFiles(transient, { "readback/bell/Spec.lean": "namespace Spec\nend Spec\n", "breaker/bell/Spec.lean": "", "writer/bell/Impl.lean": "" });
    mkdirSync(join(root, "home"), { recursive: true });
    const env = { FACTORY_TRANSIENT_DIR: transient, HOME: join(root, "home") };
    return body({ root, workspace, transient, world: worldAt(workspace, env), bell, draft, env });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export type Caller = { readonly agent?: string; readonly cwd?: string | null; readonly mode?: string };

/** The hook input Claude Code would send for this call. */
export function payload(fixture: Fixture, tool: string, input: Readonly<Record<string, unknown>>, caller: Caller = {}): Record<string, unknown> {
  return {
    session_id: "s",
    hook_event_name: "PreToolUse",
    tool_name: tool,
    tool_input: input,
    permission_mode: caller.mode ?? "default",
    ...(caller.cwd === null ? {} : { cwd: caller.cwd ?? fixture.workspace }),
    ...(caller.agent === undefined ? {} : { agent_type: caller.agent }),
  };
}

export function request(fixture: Fixture, tool: string, input: Readonly<Record<string, unknown>>, caller: Caller = {}): GuardRequest {
  const read = readRequest(payload(fixture, tool, input, caller));
  if (read.kind !== "request") throw new Error(`not a guarded call: ${tool}`);
  return read.request;
}

export function outcome(fixture: Fixture, tool: string, input: Readonly<Record<string, unknown>>, caller: Caller = {}): Outcome | null {
  return decide(request(fixture, tool, input, caller), fixture.world);
}

/** `deny:frozen-file`, `allow:…`, `ask:…` or `none`: what a test compares. */
export function verdict(fixture: Fixture, tool: string, input: Readonly<Record<string, unknown>>, caller: Caller = {}): string {
  const result = outcome(fixture, tool, input, caller);
  return result === null ? "none" : `${result.decision}:${result.rule}`;
}

export function bash(fixture: Fixture, command: string, caller: Caller = {}): string {
  return verdict(fixture, "Bash", { command }, caller);
}

export function write(fixture: Fixture, path: string, caller: Caller = {}, tool = "Write"): string {
  return verdict(fixture, tool, tool === "NotebookEdit" ? { notebook_path: path } : { file_path: path }, caller);
}

export const WRITER: Caller = { agent: "factory-writer" };
export const READER: Caller = { agent: "factory-reader" };
export const BREAKER: Caller = { agent: "factory-breaker" };
export const GATE: Caller = { agent: "factory-gate" };
export const MAIN: Caller = {};
