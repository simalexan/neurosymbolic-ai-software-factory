// One answer of the search tool, from question to certificate text: decide, check the evidence,
// print it. This is the only path by which the tools produce a certificate, and it has no switch
// that skips the self-check.
//
// An answer here is a claim. It becomes a checked answer only when the evidence gate has Lean
// accept the certificate.
import { certificateModule, certificatePath } from "../component/modules.ts";
import type { EvidenceAnswer, ModelFile } from "../types.ts";
import { noFileFor, yesFile, type CertRow, type TraceStep } from "./emit.ts";
import { termProblem } from "./lean-term.ts";
import type { Model } from "./model.ts";
import { decide, type Exploration, type Row, type Step } from "./search.ts";
import { checkRows, checkSteps } from "./self-check.ts";

/** One machine of a model: the full one (`without` null) or the one with a single switch removed. */
export type Machine = {
  readonly without: string | null;
  /** The Lean constant, for example "Model.machine" or "Model.without_dedupe". */
  readonly name: string;
  /** The switch ids removed: none or one. */
  readonly off: readonly string[];
};

/** The full machine first, then one machine per switch, in model.json's order. */
export function machinesOf(modelFile: ModelFile): Machine[] {
  return [{ without: null, name: modelFile.machine, off: [] }, ...modelFile.switches.map((entry) => ({ without: entry.id, name: entry.machine, off: [entry.id] }))];
}

export type Claim = {
  /** What evidence.json records. */
  readonly answer: EvidenceAnswer;
  /** The text of the certificate file. */
  readonly text: string;
  /** The start state as a Lean term, for the plain-words printout. */
  readonly start: string;
  /** For "yes": each step as Lean terms. Null for "no". */
  readonly steps: readonly TraceStep[] | null;
};

export type ClaimResult = { readonly ok: true; readonly claim: Claim } | { readonly ok: false; readonly problem: string };

function refuse(problem: string): ClaimResult {
  return { ok: false, problem };
}

function checkedTerm(what: string, term: unknown): string {
  const problem = termProblem(term);
  if (problem !== null) throw new TypeError(`${what} prints ${JSON.stringify(term)}, which cannot go into a certificate: ${problem}`);
  return term as string;
}

/** The rows of a "no" answer as Lean terms. */
export function leanRows<S, E>(model: Model<S, E>, rows: readonly Row<S>[]): CertRow[] {
  return rows.map((row, i) => ({ state: checkedTerm(`leanState of row ${i}`, model.leanState(row.state)), succ: [...row.succ] }));
}

/** The steps of a "yes" answer as Lean terms. */
export function leanSteps<S, E>(model: Model<S, E>, steps: readonly Step<S>[]): TraceStep[] {
  return steps.map((step, n) => ({
    event: checkedTerm(`leanEvent of step ${n + 1}`, model.leanEvent(model.events[step.event] as E)),
    state: checkedTerm(`leanState of step ${n + 1}`, model.leanState(step.state)),
  }));
}

/**
 * The tool's answer to `question` for `machine`, read off `found` (the exploration of that
 * machine). Refuses, with the reason, when the search stopped at its limit without an answer and
 * when the evidence fails the tool's own check; the first failing row is named.
 */
export function claim<S, E>(modelFile: ModelFile, model: Model<S, E>, machine: Machine, found: Exploration<S>, questionId: string): ClaimResult {
  const question = modelFile.questions.find((entry) => entry.id === questionId);
  const bad = model.bad[questionId];
  if (question === undefined || bad === undefined) return refuse(`no question ${JSON.stringify(questionId)}`);
  const names = { module: certificateModule(questionId, machine.without), state: modelFile.state, event: modelFile.event, machine: machine.name, bad: question.bad };
  const certificate = certificatePath(questionId, machine.without);
  try {
    const finding = decide(found, bad);
    const start = checkedTerm("leanState of the start state", model.leanState(model.init));
    if (finding.answer === "unknown") {
      return refuse(`more than ${finding.listed} states can be reached and none of the first ${finding.listed} is bad: no answer. Raise --max-states, or bound the model more tightly; Lean has to check every listed state`);
    }
    if (finding.answer === "no") {
      const check = checkRows(model, machine.off, bad, finding.rows);
      if (!check.ok) return refuse(`the tool's own check refused its list: ${check.problem}`);
      const rows = leanRows(model, finding.rows);
      const transitions = rows.length * model.events.length;
      return {
        ok: true,
        claim: {
          answer: { question: questionId, without: machine.without, answer: "no", states: rows.length, transitions, trace: null, certificate },
          text: noFileFor({ ...names, rows }, model.events.length),
          start,
          steps: null,
        },
      };
    }
    const check = checkSteps(model, machine.off, bad, finding.steps);
    if (!check.ok) return refuse(`the tool's own check refused its trace: ${check.problem}`);
    const steps = leanSteps(model, finding.steps);
    return {
      ok: true,
      claim: {
        answer: { question: questionId, without: machine.without, answer: "yes", states: null, transitions: null, trace: steps.map((step) => step.event), certificate },
        text: yesFile({ ...names, steps }),
        start,
        steps,
      },
    };
  } catch (error) {
    // The model's own functions run here; whatever they throw is a refusal with one line, never a stack trace.
    return refuse(`tools/model.ts failed: ${oneLine(error)}`);
  }
}

/** The first line of what was thrown: a message for a person, with no stack and no line breaks. */
export function oneLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return (message.split("\n")[0] ?? "").trim() || "an error with no message";
}
