// Deterministic child-process wrapper for lean / lake (and any other tool).
// - explicit cwd, explicit env allowlist (nothing inherited: no ELAN_TOOLCHAIN, LEAN_PATH, NODE_OPTIONS, TZ, LC_*)
// - no shell; arguments as an array
// - stdin closed; stdout and stderr captured separately as UTF-8
// - explicit timeout (SIGKILL) and explicit maxBuffer (spawnSync's default is 1 MiB, then ENOBUFS)
// - every outcome is a tagged value; nothing is thrown
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export type ToolResult =
  | { readonly kind: "exited"; readonly status: number; readonly stdout: string; readonly stderr: string }
  | { readonly kind: "timeout"; readonly stdout: string; readonly stderr: string }
  | { readonly kind: "signal"; readonly signal: string; readonly stdout: string; readonly stderr: string }
  | { readonly kind: "spawn-error"; readonly code: string };

export interface ToolOptions {
  readonly cwd: string;
  readonly timeoutMs: number;
  readonly maxBufferBytes?: number;
  readonly env?: Readonly<Record<string, string>>;
}

/** The whole environment a child sees. The elan proxies in ~/.elan/bin pick the toolchain from cwd's lean-toolchain file. */
export function toolEnv(): Record<string, string> {
  const home = homedir();
  return {
    HOME: home,
    PATH: [join(home, ".elan", "bin"), "/usr/bin", "/bin"].join(delimiter),
    LANG: "C",
    LC_ALL: "C",
    TZ: "UTC",
  };
}

export function runTool(command: string, args: readonly string[], opts: ToolOptions): ToolResult {
  let cwdIsDirectory = false;
  try {
    cwdIsDirectory = statSync(opts.cwd).isDirectory();
  } catch {
    cwdIsDirectory = false;
  }
  // Without this check a missing cwd and a missing command are both reported as ENOENT.
  if (!cwdIsDirectory) return { kind: "spawn-error", code: "CWD_NOT_A_DIRECTORY" };

  const r = spawnSync(command, [...args], {
    cwd: opts.cwd,
    env: opts.env ?? toolEnv(),
    encoding: "utf8",
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: opts.timeoutMs,
    killSignal: "SIGKILL",
    maxBuffer: opts.maxBufferBytes ?? 64 * 1024 * 1024,
  });
  const stdout = r.stdout ?? "";
  const stderr = r.stderr ?? "";
  if (r.error !== undefined) {
    const code = (r.error as NodeJS.ErrnoException).code ?? "UNKNOWN";
    return code === "ETIMEDOUT" ? { kind: "timeout", stdout, stderr } : { kind: "spawn-error", code };
  }
  if (r.status === null) return { kind: "signal", signal: r.signal ?? "UNKNOWN", stdout, stderr };
  return { kind: "exited", status: r.status, stdout, stderr };
}
