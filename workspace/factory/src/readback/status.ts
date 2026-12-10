// Reads what `status` and `freeze` both need from a component folder, once, and evaluates it.
// Anything that cannot be read is itself a blocking line: an unreadable record never counts as
// "nothing blocks".
import { readManifest } from "../component/manifest.ts";
import type { Manifest } from "../types.ts";
import { blocked, evaluate, strayReadings, type StatusLine } from "./blockers.ts";
import { next } from "./direction.ts";
import { emptyReadBack, readReadBack, READBACK_FILE, type ReadBack } from "./record-file.ts";
import { readSnapshot, type Snapshot } from "./snapshot.ts";

export type Status = {
  readonly lines: readonly StatusLine[];
  /** Readings of goals that factory.json does not list: reported, and ignored. */
  readonly notes: readonly string[];
  /** How many lines block approval. */
  readonly blocked: number;
  /** Each is null when it could not be read; a line of `lines` then says why. */
  readonly manifest: Manifest | null;
  readonly snapshot: Snapshot | null;
  readonly record: ReadBack | null;
};

function more(problems: readonly string[]): string {
  const first = problems[0] ?? "";
  return problems.length > 1 ? `${first} (and ${problems.length - 1} more)` : first;
}

/** The read-back status of the component in `dir`. Never throws; never reports "clear" on a file it could not read. */
export function readBackStatus(dir: string): Status {
  const lines: StatusLine[] = [];
  const manifest = readManifest(dir);
  if (!manifest.ok) lines.push(blocked("factory.json", `cannot be used: ${more(manifest.problems)}`, next("writer", "repairs factory.json (check-spec lists every problem)")));

  const snapshot = readSnapshot(dir);
  if (!snapshot.ok) lines.push(blocked("goal-files", `cannot be used: ${more(snapshot.problems)}`, next("writer", "restores Spec.lean, goals.md and world.md to their form (check-spec lists every problem); a sentence itself changes only on the person's word")));

  const read = readReadBack(dir);
  if (!read.ok) lines.push(blocked(READBACK_FILE, `cannot be used: ${more(read.problems)}`, next("person", `decides whether ${READBACK_FILE} is restored from version control or deleted; after a deletion the read-back starts again`)));

  if (!manifest.ok || !snapshot.ok || !read.ok) {
    return { lines, notes: [], blocked: lines.length, manifest: manifest.ok ? manifest.value : null, snapshot: snapshot.ok ? snapshot.value : null, record: read.ok ? read.value : null };
  }

  const record = read.value ?? emptyReadBack(manifest.value.component);
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  lines.push(...evaluate(record, { goalIds, sentences: snapshot.value.sentences, specSentences: snapshot.value.specSentences, against: snapshot.value.against }));
  const notes = strayReadings(record, goalIds).map((goal) => `note goal ${goal} has a reading and factory.json lists no goal ${goal}; the reading is ignored`);
  return { lines, notes, blocked: lines.filter((line) => line.next !== null).length, manifest: manifest.value, snapshot: snapshot.value, record };
}
