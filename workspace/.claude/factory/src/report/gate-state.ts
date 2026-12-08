// What a report may take from a verdict file. The one rule: the report never says more than the
// gate did. So a verdict is used only when it is a verdict of this gate for this component, fits
// the component's files as they are now, and does not contradict itself; and under a red verdict
// a line counts only when nothing but the proofs themselves failed.
//
// States, weakest first:
//   not-given     no verdict file was named (the evidence verdict is optional on the command line)
//   missing       the named file does not exist
//   unusable      the file is not a verdict of this gate for this component
//   stale         it is one, but it was computed from other files: it speaks of goals, wrong versions or
//                 answers the component does not have, or the files now have problems a gate would stop at
//   inconsistent  its own lines contradict each other: it says green and a line says otherwise, or a
//                 summary check (goals, answers) failed while its list calls every goal proven or every
//                 answer checked; read as red, and no line of it is used
//   red           its lines are used only when every failing check is about a proof itself; see `blocked`
//   green         used as it is
//
// What no state can show: that the file was written by the gate and not by hand, and that files
// which still parse have not changed since. The report says both in its own text.
import type { Check, GateName, Manifest, ModelFile, ObservedStatus, Verdict, WrongVersions } from "../types.ts";
import { code } from "./markdown.ts";
import type { VerdictRead } from "./verdict-file.ts";

export type GateState =
  | { state: "not-given" }
  | { state: "missing" }
  | { state: "unusable"; problems: string[] }
  | { state: "stale"; verdict: Verdict; problems: string[] }
  | { state: "inconsistent"; verdict: Verdict; problems: string[] }
  | {
      state: "red";
      verdict: Verdict;
      /**
       * Null when every failing check is about a proof itself (see `isProofLevel`): then the
       * gate's line for each goal, wrong version or answer is taken as it stands. Otherwise no
       * line of this verdict counts, because something the lines rest on failed: `check` is the
       * id of the first such check, or null when the verdict is red and names no failing check.
       */
      blocked: { check: string | null } | null;
    }
  | { state: "green"; verdict: Verdict };

/**
 * A failing check that says "this theorem is not there" and nothing about the ground the other
 * lines stand on: the gate's own summary checks, and the auditor's line for one obligation. Any
 * other failing check (toolchain, kit, layout, manifest, frozen, sentences, scan, build, the
 * auditor's checks on the modules, kernel, frozen-after, or an id this report does not know) may
 * mean that a line which looks proven is not. Unknown ids fall on that side on purpose.
 */
export function isProofLevel(gate: GateName, id: string): boolean {
  if (id.startsWith("obligation:")) return true;
  if (gate === "connect") return id === "observed-goals";
  return gate === "proof" ? id === "goals" || id === "wrong-versions" : id === "answers";
}

/** The level a verdict can show for itself: paranoid only with a passing `kernel-independent` check that was not skipped. */
export function shownLevel(verdict: Verdict): { level: "standard" | "paranoid"; note: string | null } {
  if (verdict.level === "standard") return { level: "standard", note: null };
  const ran = verdict.checks.some((check) => check.id === "kernel-independent" && check.ok && !check.detail.startsWith("skipped"));
  return ran ? { level: "paranoid", note: null } : { level: "standard", note: "the file says paranoid, but it holds no passing `kernel-independent` check that ran" };
}

export function failingChecks(verdict: Verdict): Check[] {
  return verdict.checks.filter((check) => !check.ok);
}

/**
 * A summary check that failed while the list it sums up says everything is done. The gate cannot
 * write such a file: `goals` fails only when some goal is not proven, `answers` only when some
 * answer is unchecked. A file written by hand can, and then neither the check nor the list is
 * believed. `wrong-versions` is not among them: it also fails for a goal no wrong version breaks.
 */
function summaryContradictions(verdict: Verdict): string[] {
  const failed = (id: string): boolean => failingChecks(verdict).some((check) => check.id === id);
  if (verdict.gate === "proof") {
    const allProven = verdict.goals.length > 0 && verdict.goals.every((goal) => goal.status === "proven");
    return failed("goals") && allProven ? ["its check goals failed, and it lists every goal as proven"] : [];
  }
  if (verdict.gate === "connect") {
    const observed = verdict.observed ?? [];
    const allHold = observed.length > 0 && observed.every((entry) => entry.status === "holds");
    return failed("observed-goals") && allHold ? ["its check observed-goals failed, and it lists every goal as holding"] : [];
  }
  const allChecked = verdict.answers.length > 0 && verdict.answers.every((entry) => entry.answer !== "unchecked");
  return failed("answers") && allChecked ? ["its check answers failed, and it lists every answer as checked"] : [];
}

function selfContradictions(verdict: Verdict): string[] {
  if (verdict.verdict !== "green") return summaryContradictions(verdict);
  const problems: string[] = [];
  const failing = failingChecks(verdict);
  if (verdict.checks.length === 0) problems.push("it says green and lists no check");
  if (failing.length > 0) problems.push(`it says green and lists ${failing.length} failing ${failing.length === 1 ? "check" : "checks"}`);
  if (verdict.gate === "connect") {
    const observed = verdict.observed ?? [];
    if (observed.length === 0) problems.push("it says green and lists no goal");
    const open = observed.filter((entry) => entry.status !== "holds");
    if (open.length > 0) problems.push(`it says green and lists ${open.length === 1 ? "a goal that does" : "goals that do"} not hold (${open.map((entry) => entry.goal).join(", ")})`);
  } else if (verdict.gate === "proof") {
    if (verdict.goals.length === 0) problems.push("it says green and lists no goal");
    const open = verdict.goals.filter((goal) => goal.status !== "proven");
    if (open.length > 0) problems.push(`it says green and lists ${open.length === 1 ? "a goal that is" : "goals that are"} not proven (${open.map((goal) => goal.id).join(", ")})`);
    if (verdict.wrong.some((entry) => !entry.proven)) problems.push("it says green and lists a wrong version that is not proven wrong");
  } else {
    if (verdict.answers.length === 0) problems.push("it says green and lists no answer");
    if (verdict.answers.some((entry) => entry.answer === "unchecked")) problems.push("it says green and lists an unchecked answer");
  }
  return problems;
}

function settle(verdict: Verdict, staleProblems: string[]): GateState {
  if (staleProblems.length > 0) return { state: "stale", verdict, problems: staleProblems };
  const contradictions = selfContradictions(verdict);
  if (contradictions.length > 0) return { state: "inconsistent", verdict, problems: contradictions };
  if (verdict.verdict === "green") return { state: "green", verdict };
  const failing = failingChecks(verdict);
  const other = failing.find((check) => !isProofLevel(verdict.gate, check.id));
  const blocked = failing.length === 0 ? { check: null } : other === undefined ? null : { check: other.id };
  return { state: "red", verdict, blocked };
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** A gate run now would stop at these problems, so a verdict that does not mention them was computed from other files. */
function filesHaveProblems(count: number): string[] {
  return count === 0 ? [] : [`the component's files now have ${count === 1 ? "a problem" : `${count} problems`} that a gate run reports, so the verdict was computed from other files`];
}

/**
 * The proof gate's state. `manifest` and `wrong` are the component's files, or null where a file
 * could not be read. `fileProblems` counts the problems of the files a gate checks before it
 * builds (factory.json, wrong.json, Spec.lean and the sentences); with any, the verdict is stale.
 */
export function proofGateState(read: VerdictRead, manifest: Manifest | null, wrong: WrongVersions | null, fileProblems: number): GateState {
  if (read.kind !== "verdict") return read.kind === "unusable" ? { state: "unusable", problems: read.problems } : { state: read.kind };
  const verdict = read.verdict;
  const stale: string[] = filesHaveProblems(fileProblems);
  if (manifest !== null) {
    const listed = verdict.goals.map((goal) => goal.id);
    const expected = manifest.goals.map((goal) => goal.id);
    if (!sameNumbers(listed, expected)) stale.push(`it lists the goals ${listed.join(", ") || "(none)"}, and factory.json has the goals ${expected.join(", ")}`);
  }
  if (wrong !== null) {
    const listed = verdict.wrong.map((entry) => `${entry.name} (goal ${entry.goal})`).sort();
    const expected = wrong.wrong.map((entry) => `${entry.name} (goal ${entry.goal})`).sort();
    if (listed.join("\n") !== expected.join("\n")) stale.push(`it lists the wrong versions ${listed.join(", ") || "(none)"}, and wrong.json has ${expected.join(", ") || "(none)"}`);
  }
  return settle(verdict, stale);
}

/**
 * The connect gate's state. `manifest` is the component's factory.json, or null; `hasObserved`
 * whether the component holds connect/observed.json. `fileProblems` is as for the proof gate.
 */
export function connectGateState(read: VerdictRead, manifest: Manifest | null, hasObserved: boolean, fileProblems: number): GateState {
  if (read.kind !== "verdict") return read.kind === "unusable" ? { state: "unusable", problems: read.problems } : { state: read.kind };
  const verdict = read.verdict;
  const stale: string[] = filesHaveProblems(fileProblems);
  if (!hasObserved) stale.push("the component has no connect/observed.json, so there is nothing a connect verdict could be about");
  if (manifest !== null) {
    const listed = (verdict.observed ?? []).map((entry) => entry.goal);
    const expected = manifest.goals.map((goal) => goal.id);
    if (!sameNumbers(listed, expected)) stale.push(`it lists the goals ${listed.join(", ") || "(none)"}, and factory.json has the goals ${expected.join(", ")}`);
  }
  return settle(verdict, stale);
}

/**
 * The connect gate's status for one goal and, when it does not hold, why. "holds" and "broken" are
 * taken only from a verdict whose lines are used, and each is lowered to "unproven" when its own
 * audit line contradicts it; a status is never raised above what the gate wrote.
 */
export function observedOf(gate: GateState, goal: number): { status: ObservedStatus; why: string | null } {
  const listed = "verdict" in gate ? (gate.verdict.observed ?? []).find((entry) => entry.goal === goal)?.status : undefined;
  if (gate.state === "green" || (gate.state === "red" && gate.blocked === null)) {
    const obligation = listed === "holds" ? `observed:goal:${goal}` : listed === "broken" ? `observed:goal-broken:${goal}` : null;
    const against = obligation === null || listed === undefined ? null : contradictedBy(gate.verdict, "connect", obligation, listed);
    if (against !== null) return { status: "unproven", why: against };
    if (listed === "holds" || listed === "broken") return { status: listed, why: null };
    return { status: "unproven", why: listed === undefined ? "the connect verdict has no line for this goal" : "the connect gate lists it as unproven" };
  }
  const unused = whyUnused(gate, "connect") ?? "the connect verdict is not used";
  return { status: "unproven", why: `${unused}${listed === undefined || listed === "unproven" ? "" : `; its line for this goal says ${listed}, and that does not count`}` };
}

/** Every (question, removed switch) pair the evidence gate has to answer, the full machine first. */
export function expectedAnswers(model: ModelFile): { question: string; without: string | null }[] {
  return model.questions.flatMap((question) => [null, ...model.switches.map((entry) => entry.id)].map((without) => ({ question: question.id, without })));
}

function answerKey(question: string, without: string | null): string {
  return `${question} ${without ?? "(full machine)"}`;
}

/**
 * The evidence gate's state. `model` is the component's model.json: null when the component has
 * none, undefined when the file could not be read. `fileProblems` is as for the proof gate, with
 * the problems of model.json counted in.
 */
export function evidenceGateState(read: VerdictRead, model: ModelFile | null | undefined, fileProblems: number): GateState {
  if (read.kind !== "verdict") return read.kind === "unusable" ? { state: "unusable", problems: read.problems } : { state: read.kind };
  const verdict = read.verdict;
  const stale: string[] = filesHaveProblems(fileProblems);
  if (model === null) {
    stale.push("the component has no model.json, so there is nothing an evidence verdict could be about");
  } else if (model !== undefined) {
    const listed = new Set(verdict.answers.map((entry) => answerKey(entry.question, entry.without)));
    const expected = expectedAnswers(model).map((entry) => answerKey(entry.question, entry.without));
    const absent = expected.filter((key) => !listed.has(key));
    const extra = [...listed].filter((key) => !expected.includes(key)).sort();
    if (absent.length > 0) stale.push(`it has no answer for: ${absent.join("; ")}`);
    if (extra.length > 0) stale.push(`it has answers model.json does not ask for: ${extra.join("; ")}`);
  }
  return settle(verdict, stale);
}

/**
 * The words for a line of a verdict that its own audit line contradicts, or null. `obligation` is
 * the auditor's id after `obligation:`, such as `goal:1`, `wrong:noDedupe` or `answer-no:Q1:all`.
 * The line is contradicted when `obligation:<id>` failed, or when the auditor printed
 * `obligation-absent:<id>`, which says the theorem is not there. A gate that names its checks
 * otherwise never trips this; it only ever lowers a status.
 */
export function contradictedBy(verdict: Verdict, name: GateName, obligation: string, says: string): string | null {
  const own = `obligation:${obligation}`;
  if (failingChecks(verdict).some((check) => check.id === own)) return `the ${name} gate lists it as ${says}, but its own check ${code(own)} failed`;
  const absent = `obligation-absent:${obligation}`;
  if (verdict.checks.some((check) => check.id === absent)) return `the ${name} gate lists it as ${says}, but its own check ${code(absent)} says the theorem is not there`;
  return null;
}

/**
 * The gate's answer for one question and one removed switch, when the verdict's lines may be
 * used; null when they may not, or the verdict has no line for it. A "no" or "yes" that its own
 * audit line contradicts is read as "unchecked", with `why` saying so.
 */
export function answerOf(gate: GateState, question: string, without: string | null): { answer: "no" | "yes" | "unchecked"; why: string | null } | null {
  if (gate.state !== "green" && !(gate.state === "red" && gate.blocked === null)) return null;
  const listed = gate.verdict.answers.find((entry) => entry.question === question && entry.without === without)?.answer;
  if (listed === undefined) return null;
  if (listed === "unchecked") return { answer: listed, why: null };
  const against = contradictedBy(gate.verdict, "evidence", `answer-${listed}:${question}:${without ?? "all"}`, listed);
  return against === null ? { answer: listed, why: null } : { answer: "unchecked", why: against };
}

/** Why no line of this gate's verdict is used, in words for the report; null when its lines are used. */
export function whyUnused(gate: GateState, name: GateName): string | null {
  switch (gate.state) {
    case "green":
      return null;
    case "red":
      if (gate.blocked === null) return null;
      return gate.blocked.check === null ? `the ${name} gate is red and names no failing check` : `the ${name} gate is red at its check ${code(gate.blocked.check)}`;
    case "not-given":
      return `no ${name} verdict was given`;
    case "missing":
      return `the ${name} verdict file does not exist`;
    case "unusable":
      return `the ${name} verdict file is not a usable verdict`;
    case "stale":
      return `the ${name} verdict does not fit the component's files`;
    case "inconsistent":
      return `the ${name} verdict contradicts itself`;
  }
}
