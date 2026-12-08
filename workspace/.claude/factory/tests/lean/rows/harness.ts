// Shared by the Lean-running tests of the rows and the probe: a throw-away components folder with a
// copy of the shipped sample (or the turnstile fixture), the kit's tools run through their own
// command-line code in this process, with the transient directory inside the test's folder, and
// the gate run the same way. Nothing is built in the workspace, and the sample is only read.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run as runFreezeBin } from "../../../bin/freeze.ts";
import { run as runProbeBin } from "../../../bin/probe.ts";
import { run as runRowsBin } from "../../../bin/rows.ts";
import { listComponentFiles } from "../../../src/component/files.ts";
import { writeLakefile } from "../../../src/component/lakefile.ts";
import { readManifest } from "../../../src/component/manifest.ts";
import { hashFrozenFiles, renderFrozen } from "../../../src/frozen/frozen-file.ts";
import { readApproval, renderApproval } from "../../../src/readback/approval.ts";
import type { Outcome } from "../../../src/readback/args.ts";
import { readRows, type RowsRecord } from "../../../src/rows/record.ts";
import { listFiles } from "../../../src/util/paths.ts";
import { copyComponent, runGate, withTransient, type GateRun } from "../sample/helpers.ts";

export const KIT = join(import.meta.dirname, "..", "..", "..");
export const WORKSPACE = join(KIT, "..", "..");
export const SAMPLE = join(WORKSPACE, "components", "bell");
export const TURNSTILE = join(import.meta.dirname, "fixtures", "turnstile");
/** Who answers in these tests: an agent rehearsing, and the record says so. */
export const REHEARSAL = "the rows tests, no person answered";

export type Place = {
  readonly root: string;
  readonly components: string;
  readonly transient: string;
  /** The component folder. */
  readonly dir: string;
  readonly component: string;
};

/** A fresh folder with a copy of `from` as `components/<component>`. */
export function place(from: string, component: string): Place {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-rows-lean-")));
  const components = join(root, "components");
  const dir = join(components, component);
  mkdirSync(dir, { recursive: true });
  copyComponent(from, dir);
  const written = writeLakefile(dir, component, listComponentFiles(dir, { frozen: [] }).files);
  if (!written.ok) throw new Error(`lakefile: ${written.detail}`);
  return { root, components, transient: join(root, "transient"), dir, component };
}

export function drop(at: Place): void {
  rmSync(at.root, { recursive: true, force: true });
}

/** A copy of the sample, thawed, with its rows taken away: a component whose rows are still to be asked. */
export function thawedSample(): Place {
  const at = place(SAMPLE, "bell");
  for (const record of ["frozen.sha256", "approval.json", "rows.json"]) rmSync(join(at.dir, record), { force: true });
  return at;
}

export function rows(at: Place, ...args: string[]): Outcome {
  return withTransient(at.transient, () => runRowsBin([...args, "--components-dir", at.components]));
}

export function freeze(at: Place, ...args: string[]): Outcome {
  return withTransient(at.transient, () => runFreezeBin([at.component, ...args, "--components-dir", at.components]));
}

export function probe(at: Place, ...args: string[]): Outcome {
  return withTransient(at.transient, () => runProbeBin([at.component, ...args, "--components-dir", at.components]));
}

export function gate(at: Place, label: string): GateRun {
  return runGate("proof", at.component, at.components, join(at.root, "gate"), label);
}

export function record(at: Place): RowsRecord {
  const read = readRows(at.dir, at.component);
  if (!read.ok || read.value === null) throw new Error(read.ok ? "no rows.json" : read.problems.join("; "));
  return read.value;
}

/** The row numbers of every `ask row` line, in order. */
export function asked(outcome: Outcome): { id: number; words: string }[] {
  return [...outcome.stdout.matchAll(/^ask row ([0-9]+): (.*)\. Should this happen\? \(allowed or forbidden\)$/gm)].map((match) => ({ id: Number(match[1]), words: match[2] ?? "" }));
}

/** The row numbers of every BLOCKED row line, in order. */
export function blockedRows(outcome: Outcome): number[] {
  return [...outcome.stdout.matchAll(/^BLOCKED row ([0-9]+) "/gm)].map((match) => Number(match[1]));
}

/**
 * The answer a reader of the bell's two sentences gives from their literal words: goal 1, "rings
 * exactly once if a press arrives", counts the rings of the whole history; goal 2 forbids a ring
 * when the button was never pressed. It does not know that an implementation answers each call
 * before it sees the next one, which is what the rows are there to show.
 */
export function literalAnswer(words: string): "allowed" | "forbidden" {
  const [flags, rest] = words.includes("; ") ? (words.split("; ") as [string, string]) : ["", words];
  const [calls, answers] = rest.split(" -> ") as [string, string];
  const pressed = flags === "pressed";
  const rings = answers.split(", ").filter((answer) => answer === "ring").length;
  if (calls.split(", ").includes("press") && rings !== 1) return "forbidden";
  if (!pressed && rings > 0) return "forbidden";
  return "allowed";
}

/** Every file under the transient directory, relative to it: what a reader of the session could open there. */
export function transientFiles(at: Place): string[] {
  try {
    return listFiles(at.transient, "", () => true);
  } catch {
    return [];
  }
}

/** Every entry under the transient directory, folders included. */
export function transientEntries(at: Place): string[] {
  try {
    return readdirSync(at.transient, { recursive: true }).map(String).sort();
  } catch {
    return [];
  }
}

/**
 * Rewrites frozen.sha256 and approval.json around edited goal files, keeping the rows and answers
 * the person gave against the old goals: what the guard and version control stand in front of. The
 * gate must still catch what changed in meaning.
 */
export function forgeRecordsAround(dir: string): void {
  const manifest = readManifest(dir);
  const approval = readApproval(dir);
  if (!manifest.ok || !approval.ok) throw new Error("the copy cannot be read");
  const hashed = hashFrozenFiles(dir, manifest.value.frozen);
  if (!hashed.ok) throw new Error(hashed.problems.join("; "));
  const spec = hashed.value.find((entry) => entry.path === "Spec.lean")?.sha256 ?? "";
  const goals = approval.value.goals.map((goal) => ({ ...goal, reading: { ...goal.reading, against: { ...goal.reading.against, spec } } }));
  writeFileSync(join(dir, "approval.json"), renderApproval({ ...approval.value, frozen: hashed.value, goals }));
  writeFileSync(join(dir, "frozen.sha256"), renderFrozen(hashed.value));
}

/** Replaces `from` (which must be there exactly once) by `to` in one file. */
export function edit(dir: string, file: string, from: string, to: string): void {
  const text = readFileSync(join(dir, file), "utf8");
  const parts = text.split(from);
  if (parts.length !== 2) throw new Error(`${file} must hold this text exactly once: ${JSON.stringify(from)}`);
  writeFileSync(join(dir, file), parts.join(to));
}
