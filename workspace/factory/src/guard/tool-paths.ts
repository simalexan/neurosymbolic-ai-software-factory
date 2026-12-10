// Which path a file tool acts on, read from its structured input. No shell text is involved, so
// the rules that use these paths are exact for the input Claude Code reports.
import { isAbsolute } from "node:path";
import { pathForms } from "./path-forms.ts";
import type { GuardRequest } from "./types.ts";

function text(request: GuardRequest, key: string): string | null {
  const value = request.input[key];
  return typeof value === "string" && value !== "" && !value.includes("\0") ? value : null;
}

function formsOf(request: GuardRequest, path: string): string[] | null {
  if (isAbsolute(path)) return pathForms("/", path);
  return request.cwd === null ? null : pathForms(request.cwd, path);
}

/** Every form of the file an Edit, MultiEdit, Write or NotebookEdit would change, or null when the input names none. */
export function writeTarget(request: GuardRequest): string[] | null {
  const path = text(request, "file_path") ?? text(request, "notebook_path");
  return path === null ? null : formsOf(request, path);
}

function hasParentSegment(pattern: string): boolean {
  return pattern.split("/").includes("..");
}

/**
 * Every form of the file a Read opens or of the folder a Grep or Glob searches, or null when it
 * cannot be told: no path where one is required, or a pattern that can leave the folder.
 */
export function readRoot(request: GuardRequest): string[] | null {
  if (request.tool === "Read") {
    const path = text(request, "file_path");
    return path === null ? null : formsOf(request, path);
  }
  const pattern = request.tool === "Glob" ? text(request, "pattern") : text(request, "glob");
  if (pattern !== null && (pattern.startsWith("/") || pattern.startsWith("~") || hasParentSegment(pattern))) return null;
  if (request.input["path"] !== undefined && text(request, "path") === null) return null;
  const root = text(request, "path");
  if (root !== null) return formsOf(request, root);
  return request.cwd === null ? null : pathForms("/", request.cwd);
}
