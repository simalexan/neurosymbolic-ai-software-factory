// Puts the search tool's claims on disk: one certificate file per answer under Certs/, then
// evidence.json. After it, Certs/ holds exactly the certificates of the answers given: a file
// named like a certificate that belongs to no answer is a leftover of an earlier run and is
// removed. The closed world gives every such path to this tool and to nothing else.
import { lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { classifyPath } from "../component/closed-world.ts";
import { compareCodeUnits } from "../util/paths.ts";
import type { Claim } from "./claim.ts";
import { EVIDENCE_FILE, renderEvidenceFile } from "./evidence-file.ts";

export const CERTIFICATES_FOLDER = "Certs";

export type Written = {
  /** Stale certificate files that were removed, as paths relative to the component folder, sorted. */
  readonly removed: readonly string[];
  /** Empty when everything was written. */
  readonly problems: readonly string[];
};

type Kind = "missing" | "file" | "folder" | "other";

/** Never follows a symlink: a link is "other", and nothing is written through it. */
function kindOf(path: string): Kind {
  try {
    const stat = lstatSync(path);
    return stat.isSymbolicLink() ? "other" : stat.isFile() ? "file" : stat.isDirectory() ? "folder" : "other";
  } catch {
    return "missing";
  }
}

/** Writes `text` unless the file already holds it, so an unchanged certificate keeps its date and Lake does not rebuild it. */
function writeIfChanged(path: string, label: string, text: string, problems: string[]): void {
  const kind = kindOf(path);
  if (kind !== "missing" && kind !== "file") {
    problems.push(`${label} is not a regular file; nothing was written over it`);
    return;
  }
  try {
    if (kind === "file" && readFileSync(path, "utf8") === text) return;
    writeFileSync(path, text);
  } catch {
    problems.push(`${label} could not be written`);
  }
}

function isCertificatePath(path: string): boolean {
  return classifyPath(path)?.leanModule?.startsWith(`${CERTIFICATES_FOLDER}.`) === true;
}

export function writeEvidence(dir: string, component: string, claims: readonly Claim[]): Written {
  const problems: string[] = [];
  const removed: string[] = [];
  const wanted = new Map(claims.map((claim) => [claim.answer.certificate, claim.text]));
  for (const path of wanted.keys()) {
    if (!isCertificatePath(path)) return { removed, problems: [`${path} is not a certificate path`] };
  }

  const folder = join(dir, CERTIFICATES_FOLDER);
  const folderKind = kindOf(folder);
  if (folderKind === "missing") {
    try {
      mkdirSync(folder);
    } catch {
      return { removed, problems: [`${CERTIFICATES_FOLDER}/ could not be created`] };
    }
  } else if (folderKind !== "folder") {
    return { removed, problems: [`${CERTIFICATES_FOLDER} is not a folder; nothing was written`] };
  }

  // Leftovers go first. On a file system that ignores case, an old q1_all.lean and a new Q1_all.lean
  // are one file: removing after writing would delete what was just written.
  for (const name of readdirSync(folder).sort(compareCodeUnits)) {
    const path = `${CERTIFICATES_FOLDER}/${name}`;
    if (wanted.has(path) || !isCertificatePath(path) || kindOf(join(folder, name)) !== "file") continue;
    try {
      unlinkSync(join(folder, name));
      removed.push(path);
    } catch {
      problems.push(`${path} is stale and could not be removed`);
    }
  }

  for (const path of [...wanted.keys()].sort(compareCodeUnits)) writeIfChanged(join(dir, path), path, wanted.get(path) ?? "", problems);
  // The index is written last and only over a complete set of certificates.
  if (problems.length === 0) writeIfChanged(join(dir, EVIDENCE_FILE), EVIDENCE_FILE, renderEvidenceFile({ component, answers: claims.map((claim) => claim.answer) }), problems);
  return { removed, problems };
}
