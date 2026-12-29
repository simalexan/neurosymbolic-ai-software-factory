// How the gate starts a child process: nothing inherited, everything named.
// The lake scout showed what a build picks up otherwise: a per-toolchain artifact cache, a config
// file in the home folder, LEAN_PATH, a toolchain chosen by a nearby lean-toolchain file. So every
// toolchain program runs through `elan run <pinned toolchain>` with exactly the variables below.
import { homedir } from "node:os";
import { join } from "node:path";
import { runToolsTogether, type ToolCall } from "../util/run-together.ts";
import { runTool, type ToolResult } from "../util/run-tool.ts";
import { TOOLCHAIN } from "./pins.ts";

/** ELAN_HOME when it is set to an absolute path, otherwise ~/.elan. One of the two things the gate reads from its own environment. */
export function elanHome(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const value = env["ELAN_HOME"];
  return value !== undefined && value.startsWith("/") ? value : join(homedir(), ".elan");
}

export type Hermetic = {
  readonly elanHome: string;
  /** An empty folder inside the build tree: no ~/.lake/config.toml, no ~/.cache. */
  readonly home: string;
  /** A fresh, empty folder inside the build tree. With the artifact cache off it stays empty. */
  readonly lakeCache: string;
};

/** The whole environment of a toolchain process. `extra` adds LEAN_SYSROOT and LEAN_PATH where a step names its own search path. */
export function hermeticEnv(hermetic: Hermetic, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    HOME: hermetic.home,
    ELAN_HOME: hermetic.elanHome,
    PATH: [join(hermetic.elanHome, "bin"), "/usr/bin", "/bin"].join(":"),
    LAKE_CACHE_DIR: hermetic.lakeCache,
    LAKE_ARTIFACT_CACHE: "false",
    LAKE_NO_CACHE: "true",
    LC_ALL: "C",
    TZ: "UTC",
    ...extra,
  };
}

function toolchainCall(hermetic: Hermetic, cwd: string, args: readonly string[], timeoutMs: number, extra: Readonly<Record<string, string>>): ToolCall {
  return { command: join(hermetic.elanHome, "bin", "elan"), args: ["run", TOOLCHAIN, ...args], opts: { cwd, timeoutMs, env: hermeticEnv(hermetic, extra) } };
}

/** Runs one program of the pinned toolchain (`lean`, `lake`, `leanchecker`) and waits for it. */
export function runToolchain(hermetic: Hermetic, cwd: string, args: readonly string[], timeoutMs: number, extra: Readonly<Record<string, string>> = {}): ToolResult {
  const call = toolchainCall(hermetic, cwd, args, timeoutMs, extra);
  return runTool(call.command, call.args, call.opts);
}

/** The same for several argument lists, one process each, at most `atOnce` at a time. The results are in the order of the lists. */
export function runToolchainTogether(hermetic: Hermetic, cwd: string, argLists: readonly (readonly string[])[], timeoutMs: number, atOnce: number, extra: Readonly<Record<string, string>> = {}): ToolResult[] {
  return runToolsTogether(argLists.map((args) => toolchainCall(hermetic, cwd, args, timeoutMs, extra)), atOnce);
}

/** How a child process ended when it did not exit by itself, in words for a check line. */
export function stoppedHow(result: ToolResult): string | null {
  switch (result.kind) {
    case "exited":
      return null;
    case "timeout":
      return "did not finish in the time allowed";
    case "signal":
      return `was stopped by ${result.signal}`;
    case "spawn-error":
      return `could not be started (${result.code})`;
  }
}

export function outputOf(result: ToolResult): { stdout: string; stderr: string } {
  return result.kind === "spawn-error" ? { stdout: "", stderr: "" } : { stdout: result.stdout, stderr: result.stderr };
}
