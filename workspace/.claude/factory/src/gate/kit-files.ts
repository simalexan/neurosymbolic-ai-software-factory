// kit.sha256: the record that the kit's own Lean code has not changed since it was frozen.
// It covers what a verdict rests on inside the kit: the certificate library (lean/), the auditor
// (audit/) and the gate's Lean helper (src/gate/lean/). It does not cover the TypeScript of the
// gate itself: a program cannot vouch for its own bytes. That is for version control and review.
//
// Format, the same as a component's frozen.sha256: `<64 lowercase hex><2 spaces><path>\n`, paths
// relative to the kit folder, sorted. The gate reads it with the strict parser here.
import { sha256OfBytes } from "../frozen/hash.ts";
import { compareCodeUnits, listFiles } from "../util/paths.ts";
import { count, firstOf } from "./detail.ts";
import { readInput, type InputFile } from "./inputs.ts";

export const KIT_RECORD = "kit.sha256";
/** Where the kit folder sits in the workspace; input labels start with it. */
export const KIT_LABEL = ".claude/factory";
/** The Lake package of the certificate library, of the auditor, and the folder of the gate's Lean helper. */
export const KIT_LIBRARY_DIR = "lean";
export const KIT_AUDIT_DIR = "audit";
export const KIT_HELPER_DIR = "src/gate/lean";
export const KIT_FOLDERS: readonly string[] = [KIT_AUDIT_DIR, KIT_LIBRARY_DIR, KIT_HELPER_DIR];
export const EXPORTER_FILE = `${KIT_HELPER_DIR}/OwnExport.lean`;

export type KitEntry = { readonly path: string; readonly sha256: string };

const LINE = /^([0-9a-f]{64}) {2}([A-Za-z0-9_][A-Za-z0-9._/-]*)$/;

/** A file a kit build reads: Lean source or a Lake configuration. READMEs and build output are not. */
export function isKitSource(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.endsWith(".lean") || name === "lakefile.toml";
}

/** Every kit source file present, as kit-relative paths, sorted. Dot-entries (.lake) and symlinks are not listed. */
export function listKitFiles(kitRoot: string): string[] {
  const found: string[] = [];
  for (const folder of KIT_FOLDERS) {
    try {
      found.push(...listFiles(kitRoot, folder, isKitSource));
    } catch {
      // A missing folder lists nothing; the record then names files that are not there.
    }
  }
  return found.sort(compareCodeUnits);
}

export function renderKitRecord(entries: readonly KitEntry[]): string {
  return [...entries]
    .sort((a, b) => compareCodeUnits(a.path, b.path))
    .map((entry) => `${entry.sha256}  ${entry.path}\n`)
    .join("");
}

/** The entries of a kit.sha256 text, or every way it departs from the canonical form. */
export function parseKitRecord(text: string): { entries: KitEntry[] } | { problems: string[] } {
  if (text === "") return { problems: [`${KIT_RECORD} is empty`] };
  const problems: string[] = [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  else problems.push(`${KIT_RECORD} does not end with a newline`);
  const entries: KitEntry[] = [];
  lines.forEach((line, index) => {
    const match = LINE.exec(line);
    const path = match?.[2] ?? "";
    if (match === null || path.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
      problems.push(`${KIT_RECORD} line ${index + 1} is not <64 lowercase hex digits><2 spaces><path>`);
      return;
    }
    const previous = entries[entries.length - 1];
    if (previous !== undefined && compareCodeUnits(previous.path, path) >= 0) problems.push(`${KIT_RECORD} line ${index + 1}: the paths are not sorted, or one is listed twice`);
    entries.push({ path, sha256: match[1] ?? "" });
  });
  return problems.length > 0 ? { problems } : { entries };
}

export type KitRead = {
  /** The kit source files that could be read, sorted by path; `label` is the workspace-relative name. */
  readonly files: InputFile[];
  /** kit.sha256 itself, when it could be read. */
  readonly record: InputFile | null;
  readonly problems: string[];
};

export function kitPath(file: InputFile): string {
  return file.label.slice(KIT_LABEL.length + 1);
}

/** Reads kit.sha256 and every kit source file present, each once. */
export function readKit(kitRoot: string): KitRead {
  const problems: string[] = [];
  const files: InputFile[] = [];
  const record = readInput(`${kitRoot}/${KIT_RECORD}`, `${KIT_LABEL}/${KIT_RECORD}`);
  if ("problem" in record) problems.push(record.problem);
  for (const path of listKitFiles(kitRoot)) {
    const read = readInput(`${kitRoot}/${path}`, `${KIT_LABEL}/${path}`);
    if ("problem" in read) problems.push(read.problem);
    else files.push(read.file);
  }
  return { files, record: "problem" in record ? null : record.file, problems };
}

/**
 * The `kit` check: the record parses, it lists exactly the kit source files present, and every
 * hash matches. An unlisted source file fails it too: Lake compiles every file under a library's
 * folder, so an extra one changes what an in-place build means even though the gate never copies it.
 */
export function checkKit(kit: KitRead): { ok: boolean; detail: string; problems: string[] } {
  const problems = [...kit.problems];
  if (kit.record !== null) {
    let text: string | null = null;
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(kit.record.bytes);
    } catch {
      problems.push(`${KIT_RECORD} is not valid UTF-8`);
    }
    const parsed = text === null ? null : parseKitRecord(text);
    if (parsed !== null && "problems" in parsed) problems.push(...parsed.problems);
    if (parsed !== null && "entries" in parsed) {
      const present = new Map(kit.files.map((file) => [kitPath(file), file.sha256] as const));
      const listed = new Set(parsed.entries.map((entry) => entry.path));
      for (const entry of parsed.entries) {
        const found = present.get(entry.path);
        if (found === undefined) problems.push(`${entry.path} is listed in ${KIT_RECORD} and is not there (or is not a kit source file)`);
        else if (found !== entry.sha256) problems.push(`${entry.path} has changed since the kit was frozen`);
      }
      for (const path of [...present.keys()].sort(compareCodeUnits)) {
        if (!listed.has(path)) problems.push(`${path} is not listed in ${KIT_RECORD}`);
      }
      if (parsed.entries.length === 0) problems.push(`${KIT_RECORD} lists nothing`);
    }
  }
  const ok = problems.length === 0;
  return { ok, detail: ok ? `${count(kit.files.length, "kit file")} match ${KIT_RECORD}` : firstOf(problems), problems };
}

/** The record text for the kit files as they are now: what kit-freeze writes. */
export function currentKitRecord(kitRoot: string): { text: string; files: number } | { problems: string[] } {
  const entries: KitEntry[] = [];
  const problems: string[] = [];
  for (const path of listKitFiles(kitRoot)) {
    const read = readInput(`${kitRoot}/${path}`, path);
    if ("problem" in read) problems.push(read.problem);
    else entries.push({ path, sha256: sha256OfBytes(read.file.bytes) });
  }
  if (entries.length === 0 && problems.length === 0) problems.push("no kit source file found");
  return problems.length > 0 ? { problems } : { text: renderKitRecord(entries), files: entries.length };
}
