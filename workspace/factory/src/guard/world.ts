// Builds the World the rules read: the workspace's folders and the transient directory.
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { workspaceRoot } from "../component/workspace.ts";
import { transientDir } from "../util/transient-dir.ts";
import { readProtectedPaths, type ProtectedPaths } from "./protected-paths.ts";
import type { World } from "./types.ts";

/**
 * The workspace the hook guards: the one this file sits in, found from the file's own place. The
 * hook's input and environment cannot move it, so a tool call cannot point the guard elsewhere.
 */
export function defaultWorkspace(): string {
  return workspaceRoot();
}

export function worldAt(workspace: string, env: Readonly<Record<string, string | undefined>> = process.env): World {
  const root = resolve(workspace);
  const components = join(root, "components");
  const transient = transientDir(env);
  let cached: ProtectedPaths | null = null;
  return {
    workspace: root,
    components,
    kit: join(root, ".claude"),
    transient,
    readback: join(transient, "readback"),
    breaker: join(transient, "breaker"),
    home: env["HOME"] !== undefined && env["HOME"].startsWith("/") ? env["HOME"] : homedir(),
    protectedPaths: () => {
      cached ??= readProtectedPaths(root, components);
      return cached;
    },
  };
}
