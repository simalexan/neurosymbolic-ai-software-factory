// The answers of the model and the map of what holds up each one (steps 10 to 12).
//
// Three rules shape this file.
// - What Lean checked is a statement about Lean names: a machine and a predicate of Model.lean.
//   model.json pairs each name with English, and no tool compares the two. So every sentence is
//   shown beside its Lean name, every answer is worded about the Lean names, and no fixed word of
//   this file states a sentence as checked. That the names mean what the sentences say is listed
//   under what was not checked.
// - A bounded model says so every time it is quoted, so the bounds stand directly above the
//   answers and again directly above the map.
// - A rule or assumption whose removal changes no answer, and a question whose answer no switch
//   holds up, are findings for the person, not failures: they are listed in words and never
//   counted against the component. Such a finding is only stated when every answer it rests on
//   was checked; otherwise the report says what is not known.
import { certificateModule, certificatePath } from "../component/modules.ts";
import type { ModelFile } from "../types.ts";
import { answerOf, whyUnused, type GateState } from "./gate-state.ts";
import { code, listOf } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

/** What the model leaves out, as a list. Called once above the answers and once above the map. */
export function boundsBlock(model: ModelFile): string[] {
  if (model.bounds.length === 0) return [`${code("model.json")} lists no bounds for this model.`, ""];
  return ["What the model leaves out (its bounds):", "", ...model.bounds.map((bound) => `- ${code(bound)}`), ""];
}

function noModel(report: ReportFacts, title: string): string[] | null {
  if (!report.model.ok) return [title, "", `The model cannot be read: ${code("model.json")} has problems (see the problems section).`];
  if (report.model.value === null) return [title, "", `This component has no model (no ${code("model.json")}), so no question was asked of one.`];
  return null;
}

/** The answer for the full machine, worded about the Lean machine and predicate it was checked for. */
function fullAnswerWords(gate: GateState, model: ModelFile, question: ModelFile["questions"][number]): string {
  const read = answerOf(gate, question.id, null);
  if (read === null) return `**not checked**: ${whyUnused(gate, "evidence") ?? "the evidence verdict has no line for it"}.`;
  const machine = code(model.machine);
  const bad = code(question.bad);
  const where = (answer: "no" | "yes"): string => `(theorem ${code(`${certificateModule(question.id, null)}.answer_${answer}`)} in ${code(certificatePath(question.id, null))})`;
  if (read.answer === "no") return `**no**. Checked by Lean: no sequence of the events of ${machine} leads from its start state to a state where ${bad} holds ${where("no")}.`;
  if (read.answer === "yes") return `**yes**. Checked by Lean: some sequence of the events of ${machine} leads from its start state to a state where ${bad} holds ${where("yes")}.`;
  if (read.why !== null) return `**unchecked**: ${read.why}.`;
  return "**unchecked**. Lean accepted neither a no certificate nor a yes certificate for it.";
}

export function answersSection(report: ReportFacts): string[] {
  const title = "## Answers in the model";
  const none = noModel(report, title);
  if (none !== null) return none;
  const model = report.model.ok ? report.model.value : null;
  if (model === null) return [title];
  return [
    title,
    "",
    ...boundsBlock(model),
    `Each answer is about two Lean names of ${code("Model.lean")}: the question's predicate, and the machine ${code(model.machine)}, which ${code("model.json")} names as the full machine. The sentence beside a predicate is the English of ${code("model.json")}; no tool compares the two (see what was not checked). Every answer holds in the model, within the bounds above.`,
    "",
    ...model.questions.map((question) => `- Question ${code(question.id)}, Lean predicate ${code(question.bad)}, the sentence ${code(question.sentence)}: ${fullAnswerWords(report.evidenceGate, model, question)}`),
  ];
}

type Checked = "no" | "yes";

/** The answer when Lean checked it as no or yes and nothing contradicts that; otherwise null. */
function checked(gate: GateState, question: string, without: string | null): Checked | null {
  const read = answerOf(gate, question, without);
  return read !== null && (read.answer === "no" || read.answer === "yes") ? read.answer : null;
}

/** For one switch: the questions whose answer changes when it is removed, and the questions where that is not known. */
export function holdsUp(gate: GateState, model: ModelFile, switchId: string): { changed: { question: string; withIt: Checked; withoutIt: Checked }[]; unknown: string[] } {
  const changed: { question: string; withIt: Checked; withoutIt: Checked }[] = [];
  const unknown: string[] = [];
  for (const question of model.questions) {
    const withIt = checked(gate, question.id, null);
    const withoutIt = checked(gate, question.id, switchId);
    if (withIt === null || withoutIt === null) unknown.push(question.id);
    else if (withIt !== withoutIt) changed.push({ question: question.id, withIt, withoutIt });
  }
  return { changed, unknown };
}

/**
 * The questions whose answer is checked for the full machine and for every machine without one
 * switch, and is the same for all of them: no switch holds that answer up. Empty when the model
 * lists no switch, since then nothing was removed.
 */
export function heldUpByNothing(gate: GateState, model: ModelFile): { question: ModelFile["questions"][number]; answer: Checked }[] {
  if (model.switches.length === 0) return [];
  return model.questions.flatMap((question) => {
    const full = checked(gate, question.id, null);
    if (full === null) return [];
    return model.switches.every((entry) => checked(gate, question.id, entry.id) === full) ? [{ question, answer: full }] : [];
  });
}

export function mapSection(report: ReportFacts): string[] {
  const title = "## What holds up each answer";
  const none = noModel(report, title);
  if (none !== null) return none;
  const model = report.model.ok ? report.model.value : null;
  if (model === null) return [title];
  const lines = [title, "", ...boundsBlock(model)];
  if (model.switches.length === 0) return [...lines, `${code("model.json")} lists no rule or assumption to remove, so nothing is known about what holds up an answer.`];
  const full = code(model.machine);
  lines.push(
    `${code("model.json")} pairs each rule or assumption below with a Lean machine that is meant to be ${full} without it. Every question was asked again of that machine, and its answer compared with the answer for ${full}.`,
    "",
  );
  for (const entry of model.switches) {
    const { changed, unknown } = holdsUp(report.evidenceGate, model, entry.id);
    const kind = entry.kind === "rule" ? "rule" : "assumption";
    const without = code(entry.machine);
    lines.push(`- ${entry.kind === "rule" ? "Rule" : "Assumption"} ${code(entry.id)}, Lean machine ${without}, the sentence ${code(entry.sentence)}`);
    for (const change of changed) {
      const bad = model.questions.find((question) => question.id === change.question)?.bad ?? change.question;
      lines.push(`  - Holds up ${code(change.question)}: the answer for ${code(bad)} is ${change.withIt} for ${full} and ${change.withoutIt} for ${without}.`);
    }
    if (unknown.length > 0) {
      lines.push(`  - Not known for ${listOf(unknown.map(code))}: the answer for ${full} or the answer for ${without} was not checked.`);
    } else if (changed.length === 0) {
      lines.push(
        `  - Holds up nothing: a finding for the person. Every question gets the same answer for ${without} as for ${full}. This is about the model's answers only: whether a proof of a goal rests on this ${kind} is not shown here. It may be dead code, a sign of a weak goal, or a gap in the model of the outside world (step 12).`,
      );
    }
  }
  const idle = heldUpByNothing(report.evidenceGate, model);
  if (idle.length > 0) {
    lines.push("", "No rule or assumption holds up these answers, each a finding for the person:", "");
    for (const { question, answer } of idle) {
      lines.push(
        `- Question ${code(question.id)}, Lean predicate ${code(question.bad)}: the answer is ${answer} for ${full} and for each machine above. Either the question asks about something no listed rule or assumption decides, or the model lacks the rule or assumption that does (step 12).`,
      );
    }
  }
  return lines;
}
