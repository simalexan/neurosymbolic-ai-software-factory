// The gate's `sentences` check: what the person wrote in goals.md and world.md is, word for word,
// what the keyword lines of Spec.lean say.
//
// goals.md: one line per goal, `N. <sentence>`, N running 1, 2, 3. world.md: one line per promise,
// `- <sentence>`. Blank lines are allowed; any other line is a problem. That is on purpose: a
// heading or a second line under a goal would be words of the person that never reach Lean.
import { join } from "node:path";
import { readManifest } from "../component/factory-json.ts";
import { readTextFile } from "../component/read-text.ts";
import type { Manifest } from "../types.ts";
import { parseSpec, type ParsedSpec } from "./parse-spec.ts";
import { SPEC_FILE } from "./read-spec.ts";
import { firstDifference, sentenceProblem } from "./sentence.ts";

export const GOALS_FILE = "goals.md";
export const WORLD_FILE = "world.md";

export type GoalSentence = { number: number; sentence: string; line: number };
export type WorldSentence = { sentence: string; line: number };

const GOAL_LINE = /^([1-9][0-9]*)\. (.*)$/;
const WORLD_LINE = /^- (.*)$/;

function linesOf(text: string, problems: string[]): string[] {
  if (!text.includes("\r")) return text.split("\n");
  problems.push("the file has carriage returns (line ends must be LF)");
  return text.replaceAll("\r", "").split("\n");
}

/** The goals of a goals.md text, in file order. Problem lines start with "line N" where they have a line. */
export function parseGoalsMd(text: string): { goals: GoalSentence[]; problems: string[] } {
  const goals: GoalSentence[] = [];
  const problems: string[] = [];
  const firstAt = new Map<number, number>();
  linesOf(text, problems).forEach((line, index) => {
    if (line.trim() === "") return;
    const at = `line ${index + 1}`;
    const match = GOAL_LINE.exec(line);
    if (match === null) {
      problems.push(`${at} is not a goal line "<number>. <sentence>"`);
      return;
    }
    const number = Number(match[1]);
    const sentence = match[2] ?? "";
    const bad = sentenceProblem(sentence);
    if (bad !== null) {
      problems.push(`${at}: ${bad}`);
      return;
    }
    const first = firstAt.get(number);
    if (first === undefined) firstAt.set(number, index + 1);
    else problems.push(`${at}: goal ${number} appears twice (first at line ${first})`);
    goals.push({ number, sentence, line: index + 1 });
  });
  if (goals.length === 0) problems.push("no goal line found");
  else if (goals.some((goal, index) => goal.number !== index + 1)) problems.push(`goals must be numbered 1, 2, 3 in order with no gaps; found ${goals.map((goal) => goal.number).join(", ")}`);
  return { goals, problems };
}

/** The promises of a world.md text, in file order. An empty list is allowed: a component may depend on nothing. */
export function parseWorldMd(text: string): { promises: WorldSentence[]; problems: string[] } {
  const promises: WorldSentence[] = [];
  const problems: string[] = [];
  const firstAt = new Map<string, number>();
  linesOf(text, problems).forEach((line, index) => {
    if (line.trim() === "") return;
    const at = `line ${index + 1}`;
    const match = WORLD_LINE.exec(line);
    if (match === null) {
      problems.push(`${at} is not a promise line "- <sentence>"`);
      return;
    }
    const sentence = match[1] ?? "";
    const bad = sentenceProblem(sentence);
    if (bad !== null) {
      problems.push(`${at}: ${bad}`);
      return;
    }
    const first = firstAt.get(sentence);
    if (first === undefined) firstAt.set(sentence, index + 1);
    else problems.push(`${at} repeats line ${first}`);
    promises.push({ sentence, line: index + 1 });
  });
  return { promises, problems };
}

/**
 * Every disagreement between the person's sentences and the keyword lines. Goals are matched by
 * number; promises and assumptions as sets, one to one. Equality is exact: same characters, same
 * spaces, same case.
 */
export function compareSentences(goals: readonly GoalSentence[], promises: readonly WorldSentence[], spec: ParsedSpec): string[] {
  const problems: string[] = [];
  const specGoals = new Map(spec.goals.map((goal) => [goal.number, goal] as const));
  const numbers = new Set(goals.map((goal) => goal.number));
  for (const goal of goals) {
    const inSpec = specGoals.get(goal.number);
    if (inSpec === undefined) problems.push(`${GOALS_FILE} line ${goal.line}: goal ${goal.number} has no "Goal ${goal.number}:" line in ${SPEC_FILE}`);
    else if (inSpec.sentence !== goal.sentence) problems.push(`${GOALS_FILE} line ${goal.line}: goal ${goal.number} is not word for word the "Goal ${goal.number}:" line of ${SPEC_FILE} (line ${inSpec.line}); ${firstDifference(goal.sentence, inSpec.sentence)}`);
  }
  for (const goal of spec.goals) {
    if (!numbers.has(goal.number ?? 0)) problems.push(`${SPEC_FILE} line ${goal.line}: "Goal ${goal.number}:" has no goal ${goal.number} in ${GOALS_FILE}`);
  }
  const assumed = new Set(spec.assumptions.map((assumption) => assumption.sentence));
  const promised = new Set(promises.map((promise) => promise.sentence));
  for (const promise of promises) {
    if (!assumed.has(promise.sentence)) problems.push(`${WORLD_FILE} line ${promise.line}: no "Assumption:" line of ${SPEC_FILE} says this word for word`);
  }
  for (const assumption of spec.assumptions) {
    if (!promised.has(assumption.sentence)) problems.push(`${SPEC_FILE} line ${assumption.line}: this "Assumption:" sentence is not a line of ${WORLD_FILE}`);
  }
  return problems;
}

/**
 * Every disagreement between factory.json and the keyword lines: goal k of the manifest must
 * name the declaration under the "Goal k:" line, and a bridge goes with sub-goals. Without this
 * a manifest could pair the person's sentence 1 with the statement of goal 2.
 */
export function compareManifest(manifest: Pick<Manifest, "goals" | "bridge">, spec: ParsedSpec): string[] {
  const problems: string[] = [];
  if (manifest.goals.length !== spec.goals.length) problems.push(`factory.json lists ${manifest.goals.length} goals and ${SPEC_FILE} has ${spec.goals.length} "Goal N:" lines`);
  for (const goal of manifest.goals) {
    const inSpec = spec.goals.find((entry) => entry.number === goal.id);
    if (inSpec !== undefined && inSpec.declaration !== null && inSpec.declaration !== goal.statement) {
      problems.push(`factory.json: the statement of goal ${goal.id} is ${goal.statement}, but the "Goal ${goal.id}:" line of ${SPEC_FILE} (line ${inSpec.line}) is above ${inSpec.declaration}`);
    }
  }
  if (manifest.bridge !== null && spec.subGoals.length === 0) problems.push(`factory.json names a bridge, but ${SPEC_FILE} has no "Sub-goal N:" line`);
  if (manifest.bridge === null && spec.subGoals.length > 0) problems.push(`${SPEC_FILE} has sub-goals, but factory.json names no bridge that ties them to the goals`);
  return problems;
}

/**
 * The `sentences` check for the component in `dir`. Passing means: goals.md, world.md and
 * Spec.lean each follow their grammar; goal N of goals.md is character for character the
 * "Goal N:" line; the promises of world.md and the "Assumption:" lines are the same set, with no
 * repeats on either side; and factory.json's goals name the declarations under those lines.
 *
 * It compares text with text. That Lean attached each sentence to the constant the text suggests
 * is checked on the compiled Spec by the auditor's doc checks, not here.
 */
export function checkSentences(dir: string): { ok: boolean; detail: string; problems: string[] } {
  const problems: string[] = [];
  const read = (name: string): string | null => {
    const file = readTextFile(join(dir, name), name);
    if (file.kind === "text") return file.text;
    problems.push(file.kind === "absent" ? `${name} is missing` : file.problem);
    return null;
  };
  const goalsText = read(GOALS_FILE);
  const worldText = read(WORLD_FILE);
  const specText = read(SPEC_FILE);

  const goals = goalsText === null ? null : parseGoalsMd(goalsText);
  const world = worldText === null ? null : parseWorldMd(worldText);
  const spec = specText === null ? null : parseSpec(specText);
  for (const problem of goals?.problems ?? []) problems.push(`${GOALS_FILE} ${problem}`);
  for (const problem of world?.problems ?? []) problems.push(`${WORLD_FILE} ${problem}`);
  for (const problem of spec?.problems ?? []) problems.push(`${SPEC_FILE} ${problem}`);

  if (goals !== null && world !== null && spec !== null) problems.push(...compareSentences(goals.goals, world.promises, spec));
  if (spec !== null) {
    const manifest = readManifest(dir);
    if (manifest.ok) problems.push(...compareManifest(manifest.value, spec));
    else problems.push(`factory.json has problems, so its goals were not compared with ${SPEC_FILE}`);
  }

  const ok = problems.length === 0;
  const first = problems[0] ?? "";
  const detail = ok
    ? `${goals?.goals.length ?? 0} goals and ${world?.promises.length ?? 0} assumptions agree with ${SPEC_FILE}`
    : problems.length === 1
      ? first
      : `${problems.length} problems; first: ${first}`;
  return { ok, detail, problems };
}
