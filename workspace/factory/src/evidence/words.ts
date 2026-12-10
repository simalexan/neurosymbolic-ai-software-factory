// The tools' answers in plain words. Every printout carries the model's bounds, and every answer
// is worded as a claim about the model: the tools never say that anything is settled, because
// only the evidence gate has Lean check a certificate.
import type { ModelFile, ModelQuestion } from "../types.ts";
import type { Claim, Machine } from "./claim.ts";

/** "1 state", "2 states". */
export function count(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Which machine an answer is about, with the sentence of the rule or assumption that was removed. */
export function machineWords(modelFile: ModelFile, machine: Machine): string {
  if (machine.without === null) return `${machine.name}, the full model: every rule and assumption in place`;
  const removed = modelFile.switches.find((entry) => entry.id === machine.without);
  return `${machine.name}, the model without the ${removed?.kind ?? "switch"} "${machine.without}": ${removed?.sentence ?? ""}`;
}

/** The bounds of the model, quoted with every answer. An empty list is said, not skipped. */
export function boundsLines(modelFile: ModelFile): string[] {
  if (modelFile.bounds.length === 0) return ["Bounds of the model: model.json lists none."];
  return ["Bounds of the model (model.json), part of every answer:", ...modelFile.bounds.map((bound) => `  - ${bound}`)];
}

/** What the evidence of a claim is, for a person. */
function evidenceLines(claim: Claim): string[] {
  const { answer } = claim;
  if (answer.answer === "no") {
    return [
      `Evidence: ${count(answer.states ?? 0, "reachable state")} and ${count(answer.transitions ?? 0, "transition")}, counted from the start state ${claim.start}. ` +
        "No listed state is bad, and every event leads from a listed state to a listed state.",
    ];
  }
  const steps = claim.steps ?? [];
  if (steps.length === 0) return [`Evidence: the start state ${claim.start} is already bad. No event is needed.`];
  return [
    `Evidence: the shortest order of events the tool found, ${count(steps.length, "event")} from the start state ${claim.start}:`,
    ...steps.map((step, n) => `  ${n + 1}. ${step.event} leads to ${step.state}`),
  ];
}

/** The whole printout of ask.ts for one answer. */
export function askLines(modelFile: ModelFile, machine: Machine, question: ModelQuestion, claim: Claim): string[] {
  return [
    `Question ${question.id}: ${question.sentence}`,
    `Machine: ${machineWords(modelFile, machine)}`,
    `Answer: ${claim.answer.answer}, in the model.`,
    ...evidenceLines(claim),
    ...boundsLines(modelFile),
    "This is the search tool's claim. It counts once the evidence gate has had Lean check its certificate.",
  ];
}

/** Which machine, in a few words: "all" or "without <switch>". */
export function machineLabel(without: string | null): string {
  return without === null ? "all" : `without ${without}`;
}

/** One line per answer for evidence.ts: "claims no ..." or "claims yes ...". */
export function claimLine(claim: Claim): string {
  const { answer } = claim;
  const size = answer.answer === "no" ? `${count(answer.states ?? 0, "state")}, ${count(answer.transitions ?? 0, "transition")}` : count(answer.trace?.length ?? 0, "event");
  return `claims ${answer.answer} ${answer.question} ${machineLabel(answer.without)}: ${size} (${answer.certificate})`;
}
