// approval.json: who approved the goals of a component, the hash of every frozen file at that
// moment, and what the person approved from: each goal's sentence beside the reading that was
// recorded for it, and every breaker finding with what was decided about it.
// Written only by bin/freeze.ts, next to frozen.sha256. Read strictly, like readback.json.
//
// What it does not show: that the named person was really asked. The tool records the name it is
// given. That a person confirmed rests on the guard hook, which asks in the main session and
// refuses the factory agents, and on version control.
import { basename, join, resolve } from "node:path";
import { arrayField, inside, objectWithKeys, shown, stringField, type Where } from "../component/json-fields.ts";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { isSafeRelativePath } from "../component/safe-path.ts";
import { parseStrictJson, type JsonValue } from "../component/strict-json.ts";
import { isComponentName } from "../component/workspace.ts";
import { FROZEN_FILE, readFrozen, type FrozenEntry } from "../frozen/frozen-file.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { digestField, goalSentenceField, nameField } from "./json-parts.ts";
import { parseFinding, parseGoalReading, type BreakerFinding, type GoalReading, type ReadBack } from "./record-file.ts";
import { CHECKSUM_KEY, checksumOf, renderSealed } from "./sealed-json.ts";
import { answeredBy, clearing, clearingProblems } from "../rows/coverage.ts";
import { ROWS_KEYS, rowsShape, type FrozenRows } from "../rows/record.ts";
import { goalList } from "../rows/vocab.ts";

export const APPROVAL_FILE = "approval.json";
const ROWS_KEY = "rows";
export const NO_ROWS = `${APPROVAL_FILE} holds no behaviour rows: a freeze from before rows wrote it, and only rows clear a goal now; the person thaws the component and freezes it again`;

/** `14 behaviour rows answered by …`, and the goals approved without rows. */
export function rowsSummary(rows: FrozenRows): string {
  const without = rows.unrowed.map((entry) => entry.goal);
  const unrowed = without.length === 0 ? "" : `; ${goalList(without)} approved without rows`;
  const answered = rows.rows.length === 0 ? "no behaviour row" : `${rows.rows.length} behaviour ${rows.rows.length === 1 ? "row" : "rows"} answered by ${answeredBy(rows)}`;
  return `${answered}${unrowed}`;
}

export type ApprovedGoal = {
  /** The sentence of goals.md that was frozen. */
  readonly sentence: string;
  /**
   * The reading the person approved it beside, as it stands in readback.json. Its own `sentence`
   * is what the reading was compared with: the same words, except after keep-lean, where the
   * person rewrote the sentence afterwards.
   */
  readonly reading: GoalReading;
};

export type Approval = {
  readonly factory: 1;
  readonly component: string;
  readonly approvedBy: string;
  /** The entries of frozen.sha256, sorted by path. */
  readonly frozen: readonly FrozenEntry[];
  /** One entry per goal of factory.json, in order. */
  readonly goals: readonly ApprovedGoal[];
  readonly findings: readonly BreakerFinding[];
  /**
   * The behaviour rows the goals were cleared through, with the answer to each, who gave it, the
   * hint Lean's proof of its verdict is built from, and the goals approved without rows. A record
   * written before rows existed has no such key and is refused: a freeze from then is thawed and
   * frozen again.
   */
  readonly rows: FrozenRows;
};

/** The approval a freeze writes. `sentences` and `record` are what `status` just found clear. */
export function buildApproval(component: string, approvedBy: string, frozen: readonly FrozenEntry[], goalIds: readonly number[], sentences: ReadonlyMap<number, string>, record: ReadBack, rows: FrozenRows): Result<Approval> {
  const goals: ApprovedGoal[] = [];
  const problems: string[] = [];
  for (const goal of goalIds) {
    const sentence = sentences.get(goal);
    const reading = record.goals.find((entry) => entry.goal === goal);
    if (sentence === undefined || reading === undefined) problems.push(`goal ${goal} has no sentence or no reading`);
    else goals.push({ sentence, reading });
  }
  if (problems.length > 0) return fail(problems);
  return ok({ factory: 1, component, approvedBy, frozen: [...frozen].sort((a, b) => compareCodeUnits(a.path, b.path)), goals, findings: record.findings, rows });
}

export function renderApproval(approval: Approval): string {
  return renderSealed(approval);
}

const TOP_KEYS = ["factory", "component", "approvedBy", "frozen", "goals", "findings", "rows", CHECKSUM_KEY];
const FROZEN_KEYS = ["path", "sha256"];
const GOAL_KEYS = ["sentence", "reading"];

function parseFrozenEntry(entry: JsonValue, index: number, problems: string[]): FrozenEntry | null {
  const what = `frozen[${index}]`;
  const here = inside({ file: APPROVAL_FILE, path: "" }, what);
  const object = objectWithKeys(entry, what, here, FROZEN_KEYS, problems);
  if (object === null) return null;
  const path = stringField(object, "path", here, problems);
  if (path !== null && !isSafeRelativePath(path)) problems.push(`${APPROVAL_FILE}: ${what}.path is not a plain relative path, found ${shown(path)}`);
  const sha256 = digestField(object, "sha256", here, problems);
  return path === null || sha256 === null || !isSafeRelativePath(path) ? null : { path, sha256 };
}

function parseApprovedGoal(entry: JsonValue, index: number, problems: string[]): ApprovedGoal | null {
  const what = `goals[${index}]`;
  const here = inside({ file: APPROVAL_FILE, path: "" }, what);
  const object = objectWithKeys(entry, what, here, GOAL_KEYS, problems);
  if (object === null) return null;
  const sentence = goalSentenceField(object, "sentence", here, problems);
  // The reading has the form it has in readback.json.
  const reading = Object.hasOwn(object, "reading") ? parseGoalReading(object["reading"] ?? null, `${what}.reading`, APPROVAL_FILE, problems) : null;
  if (reading !== null && reading.goal !== index + 1) problems.push(`${APPROVAL_FILE}: ${what}.reading.goal must be ${index + 1}, found ${reading.goal}`);
  return sentence === null || reading === null || reading.goal !== index + 1 ? null : { sentence, reading };
}

/** The approval in `text`. Accepted text is canonical: renderApproval of the result gives the same bytes back. */
export function parseApproval(text: string, folder: string | null): Result<Approval> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${APPROVAL_FILE} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file: APPROVAL_FILE, path: "" };
  const top = objectWithKeys(json.value, "the file", where, TOP_KEYS, problems);
  if (top === null) return fail(problems);
  // Said plainly: a record from before rows is not damaged, it is out of date.
  if (!Object.hasOwn(top, ROWS_KEY)) {
    const generic = problems.findIndex((problem) => problem.includes(`${ROWS_KEY} is missing`));
    if (generic >= 0) problems.splice(generic, 1);
    problems.push(NO_ROWS);
  }

  if (Object.hasOwn(top, "factory") && top["factory"] !== 1) problems.push(`${APPROVAL_FILE}: factory must be 1, found ${shown(top["factory"])}`);
  const component = stringField(top, "component", where, problems);
  if (component !== null && !isComponentName(component)) problems.push(`${APPROVAL_FILE}: component must be a component name, found ${shown(component)}`);
  else if (component !== null && folder !== null && component !== folder) problems.push(`${APPROVAL_FILE}: component is ${shown(component)} but the folder is ${shown(folder)}`);
  const approvedBy = nameField(top, "approvedBy", where, problems);

  const frozen: FrozenEntry[] = [];
  const frozenList = arrayField(top, "frozen", where, problems);
  (frozenList ?? []).forEach((entry, index) => {
    const parsed = parseFrozenEntry(entry, index, problems);
    if (parsed === null) return;
    const previous = frozen[frozen.length - 1];
    if (previous !== undefined && compareCodeUnits(previous.path, parsed.path) >= 0) problems.push(`${APPROVAL_FILE}: frozen[${index}].path is out of order or repeated`);
    frozen.push(parsed);
  });
  if (frozenList !== null && frozenList.length === 0) problems.push(`${APPROVAL_FILE}: frozen lists no file`);

  const goals: ApprovedGoal[] = [];
  const goalList = arrayField(top, "goals", where, problems);
  (goalList ?? []).forEach((entry, index) => {
    const parsed = parseApprovedGoal(entry, index, problems);
    if (parsed !== null) goals.push(parsed);
  });
  if (goalList !== null && goalList.length === 0) problems.push(`${APPROVAL_FILE}: goals lists no goal`);

  const findings: BreakerFinding[] = [];
  const findingList = arrayField(top, "findings", where, problems);
  (findingList ?? []).forEach((entry, index) => {
    const parsed = parseFinding(entry, index, APPROVAL_FILE, problems);
    if (parsed !== null) findings.push(parsed);
  });

  let rows: FrozenRows | null = null;
  const rowsValue = top[ROWS_KEY];
  if (rowsValue !== undefined) {
    if (typeof rowsValue !== "object" || rowsValue === null || Array.isArray(rowsValue)) problems.push(`${APPROVAL_FILE}: rows must be an object`);
    else {
      for (const key of Object.keys(rowsValue).sort(compareCodeUnits)) if (!ROWS_KEYS.includes(key)) problems.push(`${APPROVAL_FILE}: rows has an unknown key ${key}`);
      const shape = rowsShape(rowsValue as Record<string, unknown>, `${APPROVAL_FILE}: rows`);
      problems.push(...shape.problems);
      rows = shape.rows;
    }
  }
  const checksum = digestField(top, CHECKSUM_KEY, where, problems);
  if (problems.length > 0 || component === null || approvedBy === null || frozenList === null || goalList === null || findingList === null || rows === null || checksum === null) {
    return fail(problems.length > 0 ? problems : [`${APPROVAL_FILE} could not be read`]);
  }

  const approval: Approval = { factory: 1, component, approvedBy, frozen, goals, findings, rows };
  if (checksum !== checksumOf(approval)) return fail([`${APPROVAL_FILE}: the checksum does not match the content, so something other than freeze.ts changed the file`]);
  if (renderApproval(approval) !== text) return fail([`${APPROVAL_FILE} is not byte for byte what freeze.ts writes`]);
  return ok(approval);
}

/** The approval of the component in `dir`. A missing file is a problem: nobody approved. */
export function readApproval(dir: string): Result<Approval> {
  const file = readTextFile(join(dir, APPROVAL_FILE), APPROVAL_FILE);
  if (file.kind === "absent") return fail([`${APPROVAL_FILE} is missing: nobody approved these goals`]);
  if (file.kind === "problem") return fail([file.problem]);
  return parseApproval(file.text, basename(resolve(dir)));
}

/**
 * Whether approval.json and frozen.sha256 tell one story. Passing means:
 *   - approval.json parses strictly;
 *   - its `frozen` list is, entry for entry, what frozen.sha256 lists;
 *   - every reading in it was recorded against the Spec.lean hash that was frozen;
 *   - every goal it holds was approvable: compared as `same` with the frozen sentence, or kept
 *     by the person (keep-lean) with the sentence rewritten since;
 *   - no finding in it is open;
 *   - its behaviour rows, taken at their word, meet the clearing rule (src/rows/coverage.ts): every
 *     row answered and compared with Lean, none left in disagreement without the person's choice,
 *     and every goal cleared through rows or approved without them.
 * It does not hash the files again; that is `verifyFrozen`. It decides no row; that is the gate's
 * `rows` check.
 */
export function verifyApproval(dir: string): { ok: boolean; detail: string; problems: string[] } {
  const approval = readApproval(dir);
  const frozen = readFrozen(dir);
  const problems: string[] = [...(approval.ok ? [] : approval.problems), ...(frozen.ok ? [] : frozen.problems)];
  if (approval.ok && frozen.ok) {
    const recorded = approval.value.frozen.map((entry) => `${entry.sha256}  ${entry.path}`).join("\n");
    const listed = frozen.value.map((entry) => `${entry.sha256}  ${entry.path}`).join("\n");
    if (recorded !== listed) problems.push(`${APPROVAL_FILE} and ${FROZEN_FILE} do not list the same files with the same hashes`);
    const spec = approval.value.frozen.find((entry) => entry.path === "Spec.lean");
    if (spec === undefined) problems.push(`${APPROVAL_FILE} does not list Spec.lean among the frozen files`);
    for (const { sentence, reading } of approval.value.goals) {
      if (spec !== undefined && reading.against.spec !== spec.sha256) problems.push(`${APPROVAL_FILE}: the reading of goal ${reading.goal} was not made against the frozen Spec.lean`);
      const same = reading.comparison === "same" && reading.sentence === sentence;
      const kept = reading.resolution?.choice === "keep-lean" && reading.sentence !== sentence;
      if (!same && !kept) problems.push(`${APPROVAL_FILE}: goal ${reading.goal} was neither read as same nor kept by the person with a rewritten sentence`);
    }
    for (const finding of approval.value.findings) {
      if (finding.status === "open") problems.push(`${APPROVAL_FILE}: finding ${finding.id} was open at approval`);
    }
    // The clearing rule, the record taken at its word: a reading that is `same` clears nothing on
    // its own; rows do, or the person's choice to approve a goal without them. The gate's `rows`
    // check decides every row again.
    const rows = approval.value.rows;
    for (const problem of clearingProblems(clearing(rows, approval.value.goals.map((goal) => goal.reading.goal)))) problems.push(`${APPROVAL_FILE}: ${problem}`);
  }
  const passed = problems.length === 0;
  const first = problems[0] ?? "";
  const detail = passed && approval.ok ? `approved by ${approval.value.approvedBy}: ${approval.value.goals.length} goals, ${approval.value.frozen.length} frozen files, ${rowsSummary(approval.value.rows)}` : problems.length === 1 ? first : `${problems.length} problems; first: ${first}`;
  return { ok: passed, detail, problems };
}
