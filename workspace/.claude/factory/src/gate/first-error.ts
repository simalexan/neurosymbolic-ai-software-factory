// Finds the first problem in what `lake build` printed, without copying that output anywhere.
// Lake's log holds timings, job numbers and absolute paths, and its order depends on how the
// jobs were scheduled. So the gate takes the positioned messages only, sorts them, and reports
// one: the first by file, line and column. Pure.
import { compareCodeUnits } from "../util/paths.ts";

export type BuildMessage = {
  readonly severity: "error" | "warning";
  /** As Lake printed it: relative to the package folder for the component's own files. */
  readonly file: string;
  readonly line: number;
  readonly column: number;
  /** The first paragraph of the message, on one line; and the second too when the first ends in a colon. */
  readonly text: string;
};

const POSITIONED = /^(error|warning): (.+?):([0-9]+):([0-9]+): (.*)$/;
/** A line that starts something new in Lake's log, so the message above it has ended. */
const NEW_ENTRY = /^(?:error|warning|info|trace): |^[^\sA-Za-z0-9] \[[0-9]+\/[0-9]+\] |^Some required targets logged failures:|^Build completed/;

/** Every positioned error and warning in a `lake build` log, each with the first paragraph of its message. */
export function buildMessages(log: string): BuildMessage[] {
  const messages: BuildMessage[] = [];
  const lines = log.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const match = POSITIONED.exec(lines[i] ?? "");
    if (match === null) continue;
    const parts = [match[5] ?? ""];
    // The first paragraph only: what follows a blank line is a note, a hint or a list of search paths.
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const next = lines[j] ?? "";
      if (next.trim() === "" || NEW_ENTRY.test(next)) break;
      parts.push(next.trim());
    }
    // One exception: a paragraph that ends in a colon announces the next one. Lean writes "the
    // kernel fails with:" and puts the kernel's reason, such as a spent memory cap, after a blank line.
    if ((parts[parts.length - 1] ?? "").endsWith(":") && (lines[j] ?? "").trim() === "" && j < lines.length) {
      for (j += 1; j < lines.length; j += 1) {
        const next = lines[j] ?? "";
        if (next.trim() === "" || NEW_ENTRY.test(next)) break;
        parts.push(next.trim());
      }
    }
    messages.push({
      severity: match[1] === "warning" ? "warning" : "error",
      file: match[2] ?? "",
      line: Number(match[3]),
      column: Number(match[4]),
      text: parts.join(" ").trim(),
    });
  }
  return messages;
}

function byPosition(a: BuildMessage, b: BuildMessage): number {
  return compareCodeUnits(a.file, b.file) || a.line - b.line || a.column - b.column || compareCodeUnits(a.text, b.text);
}

export type BuildProblem = { readonly errors: number; readonly warnings: number; readonly first: BuildMessage | null };

/**
 * The problem to report for a failed build: the first error by file, line and column; when there
 * is no error, the first warning (the gate builds with --wfail, so a warning fails the build too).
 * `first` is null when the log holds no positioned message at all.
 */
export function firstBuildProblem(log: string): BuildProblem {
  const messages = buildMessages(log);
  const errors = messages.filter((message) => message.severity === "error").sort(byPosition);
  const warnings = messages.filter((message) => message.severity === "warning").sort(byPosition);
  return { errors: errors.length, warnings: warnings.length, first: errors[0] ?? warnings[0] ?? null };
}

/** What Lean says when a process passes the memory cap its command line gives it (`lean -M`). */
export const OVER_MEMORY_CAP = "excessive memory consumption detected";

/**
 * The files a build stopped in for lack of memory, sorted, each once. Lean looks at its memory
 * from time to time, so which declaration reports the cap, in which words and how often, differs
 * from run to run. The file does not: one Lean process compiles one file. A gate that quoted the
 * first positioned error here would print other bytes for the same files.
 */
export function memoryCapFiles(log: string): string[] {
  const files = buildMessages(log)
    .filter((message) => message.severity === "error" && message.text.includes(OVER_MEMORY_CAP))
    .map((message) => message.file);
  return [...new Set(files)].sort(compareCodeUnits);
}

/** `Verdict.lean:8:55: error: <text>`. */
export function showBuildMessage(message: BuildMessage): string {
  return `${message.file}:${message.line}:${message.column}: ${message.severity}: ${message.text}`;
}
