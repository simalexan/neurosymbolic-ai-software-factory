// readback.json: what the reader said about each goal, how that compares with the person's
// sentence, what the person chose where the two differ, and what the breaker found.
// Written only by bin/read-back.ts. Read strictly: every key known, every value of the right
// form, and the text byte for byte what the tool writes (sealed-json.ts).
import { basename, join, resolve } from "node:path";
import { arrayField, inside, objectWithKeys, positiveIntegerField, shown, stringField, type Where } from "../component/json-fields.ts";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { parseStrictJson, type JsonValue } from "../component/strict-json.ts";
import { isComponentName } from "../component/workspace.ts";
import { againstField, digestField, goalOrNullField, goalSentenceField, nameField, oneOfField, textField } from "./json-parts.ts";
import { CHECKSUM_KEY, checksumOf, renderSealed } from "./sealed-json.ts";
import type { Against } from "./snapshot.ts";
import { MAX_FINDING_CHARS, MAX_READING_CHARS } from "./text.ts";

export const READBACK_FILE = "readback.json";

/** How a reading stands to the person's sentence. `empty`: the Lean is true of any code, or of none. */
export const COMPARISONS = ["same", "narrower", "different", "empty"] as const;
export type Comparison = (typeof COMPARISONS)[number];

/**
 * What the person picks when a reading is not `same`.
 * keep-lean: the Lean is right, and the sentence in goals.md is to be changed to say it.
 * change-lean: the sentence is right, and the Lean goes back to the writer.
 * change-sentence: the person rewrites the goal; the Lean then follows the new sentence.
 */
export const CHOICES = ["keep-lean", "change-lean", "change-sentence"] as const;
export type Choice = (typeof CHOICES)[number];

/** handled: something was changed so the finding no longer applies. accepted: the person leaves it as it is. */
export const FINDING_MARKS = ["handled", "accepted"] as const;
export type FindingMark = (typeof FINDING_MARKS)[number];
export type FindingStatus = "open" | FindingMark;
const FINDING_STATUSES: readonly FindingStatus[] = ["open", ...FINDING_MARKS];

export type Resolution = { readonly choice: Choice; readonly by: string };

export type GoalReading = {
  readonly goal: number;
  /** The sentence of goals.md the reading was compared with, word for word. */
  readonly sentence: string;
  /** What the reader wrote, from the Lean alone. */
  readonly reading: string;
  readonly comparison: Comparison;
  /** Who or what proposed the comparison: a comparison is a judgement, and the record says whose. */
  readonly comparedBy: string;
  /** The SHA-256 of the three files as they were when the reading was recorded. */
  readonly against: Against;
  /** The person's choice. Always null while the comparison is `same`. */
  readonly resolution: Resolution | null;
};

export type BreakerFinding = {
  /** 1, 2, 3 in the order the findings were recorded. */
  readonly id: number;
  /** The goal the finding is about, or null when it is about all of them or about the world. */
  readonly goal: number | null;
  readonly finding: string;
  readonly against: Against;
  readonly status: FindingStatus;
  /** Who marked it handled or accepted. Null exactly while it is open. */
  readonly by: string | null;
};

export type ReadBack = {
  readonly factory: 1;
  readonly component: string;
  /** At most one reading per goal, sorted by goal number. */
  readonly goals: readonly GoalReading[];
  readonly findings: readonly BreakerFinding[];
};

export function emptyReadBack(component: string): ReadBack {
  return { factory: 1, component, goals: [], findings: [] };
}

/** The text of readback.json for `record`. Deterministic: the same record gives the same bytes. */
export function renderReadBack(record: ReadBack): string {
  return renderSealed(record);
}

const TOP_KEYS = ["factory", "component", "goals", "findings", CHECKSUM_KEY];
const GOAL_KEYS = ["goal", "sentence", "reading", "comparison", "comparedBy", "against", "resolution"];
const RESOLUTION_KEYS = ["choice", "by"];
const FINDING_KEYS = ["id", "goal", "finding", "against", "status", "by"];

export function parseResolution(value: JsonValue | undefined, what: string, where: Where, problems: string[]): Resolution | null {
  const here = inside(where, "resolution");
  const object = objectWithKeys(value, what, here, RESOLUTION_KEYS, problems);
  if (object === null) return null;
  const choice = oneOfField(object, "choice", here, CHOICES, problems);
  const by = nameField(object, "by", here, problems);
  return choice === null || by === null ? null : { choice, by };
}

/** `what` is where the reading sits in `file`, for problem lines: `goals[0]` here, `goals[0].reading` in approval.json. */
export function parseGoalReading(entry: JsonValue, what: string, file: string, problems: string[]): GoalReading | null {
  const here = inside({ file, path: "" }, what);
  const before = problems.length;
  const object = objectWithKeys(entry, what, here, GOAL_KEYS, problems);
  if (object === null) return null;
  const goal = positiveIntegerField(object, "goal", here, problems);
  const sentence = goalSentenceField(object, "sentence", here, problems);
  const reading = textField(object, "reading", here, MAX_READING_CHARS, problems);
  const comparison = oneOfField(object, "comparison", here, COMPARISONS, problems);
  const comparedBy = nameField(object, "comparedBy", here, problems);
  const against = Object.hasOwn(object, "against") ? againstField(object["against"], `${what}.against`, here, problems) : null;
  const resolution = !Object.hasOwn(object, "resolution") || object["resolution"] === null ? null : parseResolution(object["resolution"], `${what}.resolution`, here, problems);
  if (comparison === "same" && resolution !== null) problems.push(`${file}: ${what} has a resolution although its comparison is same`);
  if (problems.length > before || goal === null || sentence === null || reading === null || comparison === null || comparedBy === null || against === null) return null;
  return { goal, sentence, reading, comparison, comparedBy, against, resolution };
}

export function parseFinding(entry: JsonValue, index: number, file: string, problems: string[]): BreakerFinding | null {
  const what = `findings[${index}]`;
  const here = inside({ file, path: "" }, what);
  const before = problems.length;
  const object = objectWithKeys(entry, what, here, FINDING_KEYS, problems);
  if (object === null) return null;
  const id = object["id"];
  if (Object.hasOwn(object, "id") && id !== index + 1) problems.push(`${file}: ${what}.id must be ${index + 1} (finding ids run 1, 2, 3 in order), found ${shown(id)}`);
  const goal = goalOrNullField(object, "goal", here, problems);
  const finding = textField(object, "finding", here, MAX_FINDING_CHARS, problems);
  const against = Object.hasOwn(object, "against") ? againstField(object["against"], `${what}.against`, here, problems) : null;
  const status = oneOfField(object, "status", here, FINDING_STATUSES, problems);
  const by = !Object.hasOwn(object, "by") || object["by"] === null ? null : nameField(object, "by", here, problems);
  if (status === "open" && Object.hasOwn(object, "by") && object["by"] !== null) problems.push(`${file}: ${what} is open and yet names who marked it`);
  if (status !== null && status !== "open" && object["by"] === null) problems.push(`${file}: ${what} is ${status} and names nobody who marked it`);
  if (problems.length > before || goal === undefined || finding === null || against === null || status === null) return null;
  return { id: index + 1, goal, finding, against, status, by };
}

/**
 * The record in `text`. `folder` is the name of the component folder, or null to skip that
 * comparison. Accepted text is canonical: renderReadBack of the result gives the same bytes back.
 */
export function parseReadBack(text: string, folder: string | null): Result<ReadBack> {
  const json = parseStrictJson(text);
  if (!json.ok) return fail(json.problems.map((problem) => `${READBACK_FILE} ${problem}`));
  const problems: string[] = [];
  const where: Where = { file: READBACK_FILE, path: "" };
  const top = objectWithKeys(json.value, "the file", where, TOP_KEYS, problems);
  if (top === null) return fail(problems);

  if (Object.hasOwn(top, "factory") && top["factory"] !== 1) problems.push(`${READBACK_FILE}: factory must be 1, found ${shown(top["factory"])}`);
  const component = stringField(top, "component", where, problems);
  if (component !== null && !isComponentName(component)) problems.push(`${READBACK_FILE}: component must be a component name, found ${shown(component)}`);
  else if (component !== null && folder !== null && component !== folder) problems.push(`${READBACK_FILE}: component is ${shown(component)} but the folder is ${shown(folder)}`);

  const goals: GoalReading[] = [];
  const goalList = arrayField(top, "goals", where, problems);
  (goalList ?? []).forEach((entry, index) => {
    const reading = parseGoalReading(entry, `goals[${index}]`, READBACK_FILE, problems);
    if (reading === null) return;
    const previous = goals[goals.length - 1];
    if (previous !== undefined && previous.goal >= reading.goal) problems.push(`${READBACK_FILE}: goals[${index}].goal is ${reading.goal} after ${previous.goal} (one reading per goal, in order)`);
    goals.push(reading);
  });

  const findings: BreakerFinding[] = [];
  const findingList = arrayField(top, "findings", where, problems);
  (findingList ?? []).forEach((entry, index) => {
    const finding = parseFinding(entry, index, READBACK_FILE, problems);
    if (finding !== null) findings.push(finding);
  });

  const checksum = digestField(top, CHECKSUM_KEY, where, problems);
  if (problems.length > 0 || component === null || goalList === null || findingList === null || checksum === null) {
    return fail(problems.length > 0 ? problems : [`${READBACK_FILE} could not be read`]);
  }

  const record: ReadBack = { factory: 1, component, goals, findings };
  if (checksum !== checksumOf(record)) return fail([`${READBACK_FILE}: the checksum does not match the content, so something other than read-back.ts changed the file`]);
  if (renderReadBack(record) !== text) return fail([`${READBACK_FILE} is not byte for byte what read-back.ts writes`]);
  return ok(record);
}

/** The record of the component in `dir`: null when there is no readback.json yet. */
export function readReadBack(dir: string): Result<ReadBack | null> {
  const file = readTextFile(join(dir, READBACK_FILE), READBACK_FILE);
  if (file.kind === "absent") return ok(null);
  if (file.kind === "problem") return fail([file.problem]);
  return parseReadBack(file.text, basename(resolve(dir)));
}
