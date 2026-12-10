// The files no tool call may change: the frozen files of every frozen component, every
// component's records, and the two files of the observed step that one tool each writes.
//
// CLAIM. A component is frozen when its folder holds a frozen.sha256. Its frozen files are the
// paths that file lists, plus the four files every freeze must cover. The records are
// frozen.sha256, approval.json, readback.json and rows.json anywhere under components/, existing or not;
// the lock (.readback.lock) and the drafts (.<name>.draft) of the two tools that write them are
// held like records. The tool outputs are connect/observed.json (observe.ts writes it from
// production's own step) and Observed.lean (connect.ts generates it from that file) of every
// component folder, existing or not.
//
// A damaged frozen.sha256 does not unfreeze anything: the lines that still read as a hash and a
// path are kept, so breaking the record is not a way around the guard.
import { lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { REQUIRED_FROZEN } from "../component/manifest.ts";
import { FROZEN_FILE, isFrozenComponent, readFrozen } from "../frozen/frozen-file.ts";
import { LOCK_FILE } from "../readback/lock.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { anyInside, fold, isInside, pathForms, sameFileOnDisk } from "./path-forms.ts";

/** Written only by freeze.ts (the first two), read-back.ts (the third), and rows.ts and freeze.ts (the fourth). */
export const RECORD_FILES: readonly string[] = [FROZEN_FILE, "approval.json", "readback.json", "rows.json"];

const DRAFT = /^\..+\.draft$/;

/**
 * The working files of freeze.ts, read-back.ts and rows.ts in a component folder: the lock a writing
 * command holds, and the hidden draft a record is written to before it is renamed into place.
 * They are the tools' own, like the records: a lock put there by hand stops every later
 * recording, and nothing but the tool has a reason to touch a draft.
 */
export function isToolFile(name: string): boolean {
  return fold(name) === fold(LOCK_FILE) || DRAFT.test(fold(name));
}

/** The tool files that are known by name for every component: the lock, and the draft of each record. */
const TOOL_FILES: readonly string[] = [LOCK_FILE, ...RECORD_FILES.map((name) => `.${name}.draft`)];

/**
 * Files of a component that one tool writes and nobody else: a hand-written observed.json could
 * hold a table production never produced, and the gate's byte check alone does not see that (the
 * CI re-run does). Observed.lean edited by hand the gate does see; the guard keeps the edit from
 * being made in the first place, as it does for the records.
 */
export const TOOL_OUTPUTS: readonly { readonly path: string; readonly tool: string }[] = [
  { path: "connect/observed.json", tool: "observe.ts" },
  { path: "Observed.lean", tool: "connect.ts observed" },
];

/** The one tool that writes the file `shown` names, for a tool output; null for any other file. */
export function toolOf(shown: string): string | null {
  return TOOL_OUTPUTS.find((output) => shown.endsWith(`/${output.path}`))?.tool ?? null;
}

export type ProtectedKind = "frozen" | "record" | "output";

export type ProtectedFile = {
  readonly kind: ProtectedKind;
  /** Relative to the workspace, forward slashes: what a reason shows. */
  readonly shown: string;
  readonly path: string;
  readonly forms: readonly string[];
  readonly exists: boolean;
};

export type Hit = { readonly kind: ProtectedKind; readonly shown: string };

export type ProtectedPaths = {
  readonly files: readonly ProtectedFile[];
  /** The protected file that these forms of one path name, if any. */
  readonly named: (forms: readonly string[]) => Hit | null;
  /** That file, or an existing protected file inside the folder these forms name. */
  readonly under: (forms: readonly string[]) => Hit | null;
};

const LENIENT_LINE = /^[0-9A-Fa-f]{64}[ \t]+\*?(.+?)[ \t\r]*$/;
const MAX_RECORD_BYTES = 4 * 1024 * 1024;

/** The paths a damaged frozen.sha256 still names. Never throws. */
function lenientPaths(dir: string): string[] {
  try {
    const text = readFileSync(join(dir, FROZEN_FILE)).subarray(0, MAX_RECORD_BYTES).toString("utf8");
    const paths: string[] = [];
    for (const line of text.split("\n")) {
      const match = LENIENT_LINE.exec(line);
      const path = match?.[1];
      if (path !== undefined && isInside(resolve(dir, path), dir) && resolve(dir, path) !== dir) paths.push(relative(dir, resolve(dir, path)));
    }
    return paths;
  } catch {
    return [];
  }
}

/** The frozen paths of one component folder, relative to it. Empty when the component is not frozen. */
export function frozenPathsOf(dir: string): string[] {
  if (!isFrozenComponent(dir)) return [];
  const read = readFrozen(dir);
  const listed = read.ok ? read.value.map((entry) => entry.path) : lenientPaths(dir);
  return [...new Set([...REQUIRED_FROZEN, ...listed])].sort(compareCodeUnits);
}

function existsOnDisk(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function componentFolders(components: string): string[] {
  try {
    return readdirSync(components)
      .sort(compareCodeUnits)
      .filter((name) => {
        try {
          // statSync follows a link: a linked component folder is a layout problem, and still protected.
          return statSync(join(components, name)).isDirectory();
        } catch {
          return false;
        }
      });
  } catch {
    return [];
  }
}

export function readProtectedPaths(workspace: string, components: string): ProtectedPaths {
  const files: ProtectedFile[] = [];
  const add = (kind: ProtectedKind, name: string, rel: string): void => {
    const path = join(components, name, rel);
    const shown = relative(workspace, path).split("\\").join("/");
    files.push({ kind, shown, path, forms: pathForms("/", path), exists: existsOnDisk(path) });
  };
  for (const name of componentFolders(components)) {
    for (const rel of frozenPathsOf(join(components, name))) add("frozen", name, rel);
    for (const rel of RECORD_FILES) add("record", name, rel);
    for (const rel of TOOL_FILES) add("record", name, rel);
    for (const output of TOOL_OUTPUTS) add("output", name, output.path);
  }
  // A frozen entry comes before a record entry of the same path, so frozen.sha256 reads as a record
  // only where no freeze lists it.
  const componentsForms = pathForms("/", components);
  const records = new Set(RECORD_FILES.map(fold));

  const named = (forms: readonly string[]): Hit | null => {
    const folded = new Set(forms.map(fold));
    for (const file of files) {
      if (file.forms.some((form) => folded.has(fold(form)))) return { kind: file.kind, shown: file.shown };
    }
    for (const file of files) {
      if (file.exists && forms.some((form) => sameFileOnDisk(form, file.path))) return { kind: file.kind, shown: file.shown };
    }
    // A record of a component folder that does not exist yet, or one a level deeper than it belongs.
    for (const form of forms) {
      if (!records.has(fold(basename(form))) && !isToolFile(basename(form))) continue;
      const root = componentsForms.find((candidate) => isInside(form, candidate) && fold(form) !== fold(candidate));
      if (root !== undefined) return { kind: "record", shown: `components/${form.slice(root.length + 1)}` };
    }
    return null;
  };

  const under = (forms: readonly string[]): Hit | null => {
    const exact = named(forms);
    if (exact !== null) return exact;
    for (const file of files) {
      if (file.exists && anyInside(file.forms, forms)) return { kind: file.kind, shown: file.shown };
    }
    return null;
  };

  return { files, named, under };
}
