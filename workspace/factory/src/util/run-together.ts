// Several tools at once, for a caller that stays synchronous.
// spawnSync waits for one child at a time, so this file is also the program it starts: one Node
// process, with an empty environment and the calls as JSON on stdin, which runs the children with
// `spawn` and prints their results as one JSON array. Each result means what runTool's means.
// A helper that cannot do its work turns every call into HELPER_FAILED, never into an exit 0.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runTool, toolEnv, type ToolOptions, type ToolResult } from "./run-tool.ts";

export interface ToolCall {
  readonly command: string;
  readonly args: readonly string[];
  readonly opts: ToolOptions;
}

// runTool's default, so a call without a cap has the same one here.
const DEFAULT_MAX_BUFFER = 64 * 1024 * 1024;
// JSON writes one byte of output as at most six characters (\u0001).
const JSON_GROWTH = 6;
const HELPER_SPARE_MS = 60_000;
const HELPER_SPARE_BYTES = 1024 * 1024;

const helperFailed = (): ToolResult => ({ kind: "spawn-error", code: "HELPER_FAILED" });

function isToolResult(value: unknown): value is ToolResult {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  if (r["kind"] === "spawn-error") return typeof r["code"] === "string";
  if (typeof r["stdout"] !== "string" || typeof r["stderr"] !== "string") return false;
  if (r["kind"] === "exited") return typeof r["status"] === "number";
  if (r["kind"] === "signal") return typeof r["signal"] === "string";
  return r["kind"] === "timeout";
}

/**
 * Runs the calls, at most `atOnce` at a time, and gives their results in the order of the calls.
 * `helper` is named only by the test that plants a helper which cannot do its work.
 */
export function runToolsTogether(calls: readonly ToolCall[], atOnce: number, helper: string = fileURLToPath(import.meta.url)): ToolResult[] {
  if (calls.length <= 1 || atOnce <= 1) return calls.map((call) => runTool(call.command, call.args, call.opts));
  // The default environment is resolved here: the helper has none to derive it from.
  const whole = calls.map((call) => ({ ...call, opts: { ...call.opts, env: call.opts.env ?? toolEnv() } }));
  const rounds = Math.ceil(calls.length / atOnce);
  const longest = Math.max(...calls.map((call) => call.opts.timeoutMs));
  const caps = calls.reduce((sum, call) => sum + (call.opts.maxBufferBytes ?? DEFAULT_MAX_BUFFER), 0);
  try {
    const r = spawnSync(process.execPath, [helper], {
      env: {},
      input: JSON.stringify({ calls: whole, atOnce }),
      encoding: "utf8",
      shell: false,
      timeout: rounds * longest + HELPER_SPARE_MS,
      killSignal: "SIGKILL",
      maxBuffer: JSON_GROWTH * caps + HELPER_SPARE_BYTES,
    });
    if (r.error === undefined && r.status === 0) {
      const results: unknown = JSON.parse(r.stdout);
      if (Array.isArray(results) && results.length === calls.length && results.every(isToolResult)) return results;
    }
  } catch {
    // Output that is no JSON, or too long for one string: the same failure as a dead helper.
  }
  return calls.map(helperFailed);
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** runTool with `spawn`: the same checks, limits and order of precedence among the endings. */
function runChild(call: ToolCall): Promise<ToolResult> {
  const { command, args, opts } = call;
  if (!isDirectory(opts.cwd)) return Promise.resolve({ kind: "spawn-error", code: "CWD_NOT_A_DIRECTORY" });
  const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? "UNKNOWN";
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(command, [...args], { cwd: opts.cwd, env: opts.env ?? {}, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      resolve({ kind: "spawn-error", code: codeOf(error) });
      return;
    }
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    // One cap for both streams together, as spawnSync counts it.
    let size = 0;
    let stopped: "timeout" | "overflow" | null = null;
    const stop = (why: "timeout" | "overflow"): void => {
      if (stopped !== null) return;
      stopped = why;
      child.kill("SIGKILL");
      // A grandchild may hold the pipes open: they are closed here, as spawnSync closes them.
      child.stdout?.destroy();
      child.stderr?.destroy();
    };
    const collect = (into: Buffer[]) => (chunk: Buffer): void => {
      size += chunk.length;
      if (size > (opts.maxBufferBytes ?? DEFAULT_MAX_BUFFER)) stop("overflow");
      else into.push(chunk);
    };
    child.stdout?.on("data", collect(out));
    child.stderr?.on("data", collect(err));
    const timer = setTimeout(() => stop("timeout"), opts.timeoutMs);
    child.on("error", (error) => {
      // With a process id the child did start, and `close` tells how it ended.
      if (child.pid !== undefined) return;
      clearTimeout(timer);
      resolve({ kind: "spawn-error", code: codeOf(error) });
    });
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (stopped === "overflow") resolve({ kind: "spawn-error", code: "ENOBUFS" });
      else if (stopped === "timeout") resolve({ kind: "timeout", stdout, stderr });
      else if (status === null) resolve({ kind: "signal", signal: signal ?? "UNKNOWN", stdout, stderr });
      else resolve({ kind: "exited", status, stdout, stderr });
    });
  });
}

async function runHelper(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const { calls, atOnce } = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { calls: ToolCall[]; atOnce: number };
  const results: ToolResult[] = new Array<ToolResult>(calls.length);
  // The workers share one iterator, so each call is taken once, in order.
  const waiting = calls.entries();
  const worker = async (): Promise<void> => {
    for (const [index, call] of waiting) results[index] = await runChild(call);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, calls.length) }, worker));
  process.stdout.write(JSON.stringify(results));
}

if (import.meta.main) void runHelper();
