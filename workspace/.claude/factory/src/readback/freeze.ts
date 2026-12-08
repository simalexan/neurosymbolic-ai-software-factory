// Step 5: the person approves the statements and the goal files are frozen by hash.
//
// CLAIM. If `freezeComponent` returns `frozen: true`, then at the moment it wrote the two records
//   - factory.json parsed strictly, and the folder held only what a component may hold;
//   - goals.md and world.md agreed word for word with the keyword lines of Spec.lean;
//   - the scan found no banned construct in Spec.lean read as a frozen file;
//   - nothing blocked approval in the read-back record (blockers.ts states what that means);
//   - Lean decided every behaviour row in a scratch tree, each answer agreed with it or the person
//     chose, and every goal was cleared through rows or approved without them (src/rows/check.ts);
//     no answer, choice or approval without rows was an agent's draft, unless `draftAnswers`;
//   - frozen.sha256 lists exactly the paths factory.json freezes, each with the SHA-256 the file
//     had both before and after those checks ran;
//   - approval.json names who approved and holds those hashes, the readings they approved from, and
//     the rows with Lean's hints; rows.json holds the same rows.
// The records are then read back with the strict readers; a freeze that cannot read its own
// records removes them and fails.
//
// WHAT IT LEAVES OUT. It runs Lean only on the rows, in a scratch tree: that Spec.lean compiles as
// the gate builds it, and that its compiled doc strings are the sentences, is the gate's business.
// It cannot know that the name it is given belongs to a person who was asked, nor that an answer
// not marked as a draft was given by a person. And it does not protect the records afterwards: the guard hook refuses
// edits, and the gate's `frozen` check is what a verdict rests on.
import { join } from "node:path";
import { checkLayout } from "../component/layout.ts";
import { MANIFEST_FILE, readManifest } from "../component/manifest.ts";
import { readTextFile } from "../component/read-text.ts";
import type { Result } from "../component/result.ts";
import { FROZEN_FILE, hashFrozenFiles, renderFrozen, verifyFrozen, type FrozenEntry } from "../frozen/frozen-file.ts";
import { scanLean } from "../scan/scan-lean.ts";
import { SPEC_FILE } from "../spec/read-spec.ts";
import { checkSentences, GOALS_FILE, WORLD_FILE } from "../spec/sentences.ts";
import { APPROVAL_FILE, buildApproval, renderApproval, verifyApproval } from "./approval.ts";
import { renderLine } from "./blockers.ts";
import { next, withNext, type Next } from "./direction.ts";
import type { Against } from "./snapshot.ts";
import { readBackStatus } from "./status.ts";
import { removeRecordFile, writeRecordFile } from "./write-record.ts";
import type { RowsCheck } from "../rows/check.ts";
import { draftWords, frozenPart, writeRows } from "../rows/record.ts";

export type FreezeOutcome = {
  readonly frozen: boolean;
  /** True when the tool failed at its own work (it could not write or re-read its records), as opposed to refusing. */
  readonly broken: boolean;
  /** What to print, one line each, in order. */
  readonly lines: readonly string[];
};

function refused(check: string, fact: string, direction: Next): string {
  return `REFUSED ${withNext(`${check} ${fact}`, direction)}`;
}

function exists(dir: string, name: string): boolean {
  return readTextFile(join(dir, name), name).kind !== "absent";
}

/** True when either record of a freeze is there: half a freeze is still a freeze to thaw. */
export function hasFreezeRecords(dir: string): boolean {
  return exists(dir, FROZEN_FILE) || exists(dir, APPROVAL_FILE);
}

function sameEntries(a: readonly FrozenEntry[], b: readonly FrozenEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => entry.path === b[index]?.path && entry.sha256 === b[index]?.sha256);
}

/** Whether the three files the read-back status was computed from are the ones that were hashed for the freeze. */
function readAsFrozen(entries: readonly FrozenEntry[], against: Against): boolean {
  const hashOf = (path: string): string | undefined => entries.find((entry) => entry.path === path)?.sha256;
  return hashOf(SPEC_FILE) === against.spec && hashOf(GOALS_FILE) === against.goals && hashOf(WORLD_FILE) === against.world;
}

const STOP_EDITING = next("writer", "stops editing the goal files; then the person runs the freeze again");

/**
 * Why the files cannot be frozen as hashed, or null when they can: every file was there, the
 * hashes taken before the checks are the hashes taken after them, and the three files the
 * read-back status was computed from are among them with the same hashes. `against` is null
 * when the status could not read those files, which the status itself has already refused.
 */
export function filesRefusal(before: Result<FrozenEntry[]>, after: Result<FrozenEntry[]>, against: Against | null): { fact: string; next: Next } | null {
  if (!before.ok || !after.ok) {
    const problems = !after.ok ? after.problems : !before.ok ? before.problems : [];
    return { fact: `${problems[0] ?? ""}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""}`, next: next("writer", "provides every file factory.json freezes") };
  }
  if (!sameEntries(before.value, after.value)) return { fact: "a file to be frozen changed while it was being checked", next: STOP_EDITING };
  if (against !== null && !readAsFrozen(after.value, against)) return { fact: "a goal file changed between the read-back check and the hashing", next: STOP_EDITING };
  return null;
}

function thawCommand(component: string): string {
  return `node .claude/factory/bin/freeze.ts ${component} --thaw --approved-by <name>`;
}

export type FreezeOptions = {
  /** Accept answers, choices and approvals without rows that an agent gave as a draft (`make freeze DRAFT=1`). */
  readonly draftAnswers: boolean;
  /** Lean decides the rows: src/rows/check.ts in the tool; the fast tests give a stand-in, since they run no Lean. */
  readonly rows: (dir: string, component: string) => RowsCheck;
};

/** Freezes the component in `dir` in the name of `approvedBy`, or refuses and says who acts next. */
export function freezeComponent(dir: string, component: string, approvedBy: string, options: FreezeOptions): FreezeOutcome {
  if (hasFreezeRecords(dir)) {
    const line = refused("frozen", `${component} is already frozen`, next("person", `thaws it first, which opens the goals again: ${thawCommand(component)}`));
    return { frozen: false, broken: false, lines: [line, `NOT FROZEN ${component} (1 refusal)`] };
  }

  const lines: string[] = [];
  let refusals = 0;
  const refuse = (check: string, fact: string, direction: Next): void => {
    refusals += 1;
    lines.push(refused(check, fact, direction));
  };

  const manifest = readManifest(dir);
  const frozenPaths = manifest.ok ? manifest.value.frozen : [];
  // Hashed before the checks and again after them: what is frozen is what was checked.
  const before = hashFrozenFiles(dir, frozenPaths);

  if (manifest.ok) lines.push(`ok manifest factory.json: ${manifest.value.goals.length} goals, ${manifest.value.frozen.length} frozen paths`);
  else refuse("manifest", `${manifest.problems[0] ?? ""}${manifest.problems.length > 1 ? ` (and ${manifest.problems.length - 1} more)` : ""}`, next("writer", "repairs factory.json (check-spec lists every problem)"));

  const sentences = checkSentences(dir);
  if (sentences.ok) lines.push(`ok sentences ${sentences.detail}`);
  else refuse("sentences", sentences.detail, next("writer", "makes the keyword lines of Spec.lean say goals.md and world.md word for word (check-spec lists every problem); a sentence itself changes only on the person's word"));

  const layout = checkLayout(dir, manifest.ok ? manifest.value : { component, frozen: [] });
  if (layout.ok) lines.push(`ok layout ${layout.detail}`);
  else refuse("layout", layout.detail, next("writer", `removes what a component may not hold and rewrites lakefile.toml (lakefile.ts ${component} --write)`));

  const spec = readTextFile(join(dir, SPEC_FILE), SPEC_FILE);
  if (spec.kind !== "text") {
    refuse("scan", spec.kind === "absent" ? `${SPEC_FILE} is missing` : spec.problem, next("writer", `provides ${SPEC_FILE}`));
  } else {
    const findings = scanLean(spec.text, "frozen");
    const first = findings[0];
    if (first === undefined) lines.push(`ok scan ${SPEC_FILE} holds no banned construct`);
    else refuse("scan", `${SPEC_FILE}:${first.line}:${first.column} ${first.rule} ${first.message}${findings.length > 1 ? ` (and ${findings.length - 1} more findings)` : ""}`, next("writer", `rewrites that part of ${SPEC_FILE} (scan.ts lists every finding)`));
  }

  const status = readBackStatus(dir);
  for (const line of status.lines) {
    // The manifest check above already refused for an unreadable factory.json: one refusal per cause.
    if (line.id === MANIFEST_FILE) continue;
    lines.push(renderLine(line));
    if (line.next !== null) refusals += 1;
  }
  for (const note of status.notes) lines.push(note);

  // The clearing rule: rows clear a goal; a reading may only block. The freeze has Lean decide the
  // rows itself, as `make report` runs the gates itself: a line in a file could be written by hand.
  // Not on an unreadable factory.json: the manifest check refused already, one refusal per cause.
  const rows = manifest.ok ? options.rows(dir, component) : { lines: [], blocked: 0, record: null };
  lines.push(...rows.lines);
  refusals += rows.blocked;
  const frozenRows = rows.blocked === 0 && rows.record !== null ? rows.record : null;
  if (manifest.ok && rows.blocked === 0 && rows.record === null) refuse("rows", "Lean decided no row", next("main session", `runs rows.ts check ${component} and relays its lines`));
  const drafts = frozenRows === null ? null : draftWords(frozenRows);
  if (drafts !== null && !options.draftAnswers) {
    refuse("rows", drafts, next("person", `answers the rows themselves, or freezes a draft knowingly: make freeze COMPONENT=${component} APPROVED_BY="<a name that says it is a draft>" DRAFT=1`));
  } else if (drafts !== null) lines.push(`ok rows draft answers accepted (DRAFT=1): ${drafts}`);

  if (manifest.ok) {
    const after = hashFrozenFiles(dir, frozenPaths);
    const changed = filesRefusal(before, after, status.snapshot?.against ?? null);
    if (changed !== null) refuse("files", changed.fact, changed.next);
    else if (after.ok) lines.push(`ok files ${after.value.length} files read and hashed, unchanged during the checks`);

    if (refusals === 0 && after.ok && status.record !== null && status.snapshot !== null && frozenRows !== null) {
      const approval = buildApproval(component, approvedBy, after.value, manifest.value.goals.map((goal) => goal.id), status.snapshot.sentences, status.record, frozenPart(frozenRows));
      if (!approval.ok) return { frozen: false, broken: true, lines: [...lines, `freeze: the approval could not be built: ${approval.problems.join("; ")}`] };
      // rows.json with Lean's hints, then approval.json: frozen.sha256 last, the file that makes the component count as frozen.
      const written = writeRows(dir, frozenRows) ?? writeRecordFile(dir, APPROVAL_FILE, renderApproval(approval.value)) ?? writeRecordFile(dir, FROZEN_FILE, renderFrozen(after.value));
      const recheck = written === null ? [...verifyFrozen(dir, manifest.value).problems, ...verifyApproval(dir).problems] : [written];
      if (recheck.length > 0) {
        removeRecordFile(dir, FROZEN_FILE);
        removeRecordFile(dir, APPROVAL_FILE);
        return { frozen: false, broken: true, lines: [...lines, `freeze: the records could not be written and read back, so nothing is frozen: ${recheck[0] ?? ""}`] };
      }
      lines.push(`FROZEN ${component}: ${after.value.length} files hashed into ${FROZEN_FILE}, approved by ${approvedBy} (${APPROVAL_FILE}). A changed goal now goes back to the person.`);
      return { frozen: true, broken: false, lines };
    }
  }

  lines.push(`NOT FROZEN ${component} (${refusals} ${refusals === 1 ? "refusal" : "refusals"})`);
  return { frozen: false, broken: false, lines };
}

export type ThawOutcome = { readonly thawed: boolean; readonly lines: readonly string[] };

/** Removes frozen.sha256 and approval.json, so that a changed goal can go back to the person. */
export function thawComponent(dir: string, component: string, by: string): ThawOutcome {
  if (!hasFreezeRecords(dir)) {
    return { thawed: false, lines: [refused("thaw", `${component} is not frozen, so there is nothing to thaw`, next("person", `approves the goals with freeze.ts ${component} --approved-by <name> once the read-back is clear`))] };
  }
  const removed = [FROZEN_FILE, APPROVAL_FILE].filter((name) => removeRecordFile(dir, name));
  return {
    thawed: true,
    lines: [
      `THAWED ${component} by ${by}: removed ${removed.join(" and ")}. The goals are open again.`,
      "A changed goal is read back and approved again before the next freeze, and every proof and certificate goes through the gates again.",
    ],
  };
}
