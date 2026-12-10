// Which edited file the scan hook looks at, and under which scan class.
//
// The hook acts only on a `.lean` file inside the workspace's components/ folder. The kit's own
// Lean, its tests and their fixtures hold banned constructs on purpose and are never scanned here.
//
// CLAIM. The class is the one the gate's `scan` check gives the same file: the hook calls the
// gate's own function (`scanClass`), which goes by the file's place in the component and never by
// what factory.json freezes. So what the hook reports after an edit is what the gate would report
// for that file.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { scanClass } from "../gate/text-checks.ts";
import type { FileClass } from "../scan/scan-lean.ts";
import { fold, isInside, physical } from "./path-forms.ts";

export type EditedLeanFile = {
  /** The file on disk, links resolved. */
  readonly path: string;
  /** `components/<name>/<file>`, forward slashes: what the findings show. */
  readonly shown: string;
  readonly fileClass: FileClass;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write"]);

/**
 * The file a path really names: links resolved and, where the file system ignores letter case,
 * spelled as the folder spells it, so `spec.lean` is scanned as the `Spec.lean` it is.
 */
function onDisk(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return physical(path);
  }
}

/** The Lean file of a component that this PostToolUse input reports as edited, or null when the hook has nothing to do. */
export function editedLeanFile(payload: unknown, components: string): EditedLeanFile | null {
  if (!isRecord(payload) || typeof payload["tool_name"] !== "string" || !EDIT_TOOLS.has(payload["tool_name"])) return null;
  const input = payload["tool_input"];
  const file = isRecord(input) ? input["file_path"] : undefined;
  if (typeof file !== "string" || file === "" || file.includes("\0")) return null;
  const cwd = typeof payload["cwd"] === "string" && payload["cwd"].startsWith("/") ? payload["cwd"] : null;
  if (!file.startsWith("/") && cwd === null) return null;
  const path = onDisk(resolve(cwd ?? "/", file));
  const root = onDisk(components);
  if (!path.endsWith(".lean") || !isInside(path, root) || fold(path) === fold(root)) return null;
  const inComponents = path.slice(root.length + 1);
  const slash = inComponents.indexOf("/");
  // A Lean file lying in components/ itself belongs to no component: it is held to the rules of a written file.
  const fileClass = slash < 0 ? "written" : scanClass(inComponents.slice(slash + 1));
  return { path, shown: `components/${inComponents}`, fileClass };
}
