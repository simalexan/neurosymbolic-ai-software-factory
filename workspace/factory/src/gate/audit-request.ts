// The request the gate sends to the auditor, built from the approved manifest (factory.json), the
// two lists a writer keeps (wrong.json, model.json), the modules the gate compiled and the keyword
// lines of the frozen Spec.lean. Nothing in it comes from a proof file or from an agent's claim.
// The format is fixed by audit/README.md. Pure: no file access.
import { certificateModule } from "../component/modules.ts";
import { OBSERVED_HANDLER, OBSERVED_MODULE } from "../connect/observed-lean.ts";
import type { AuditDeclaredIn, AuditObligation as SharedObligation, AuditRequest as SharedRequest, GateName, Manifest, ModelFile, TypeExpression, WrongVersions } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { ALLOWED_AXIOMS, KIT_MODULE_PREFIX } from "./pins.ts";
import { rowConstructors, rowsToProve } from "../rows/gate.ts";
import { CHECK_MODULE, ROWS_MODULE, rowTheorem } from "../rows/lean.ts";
import { rowedGoals, type FrozenRows } from "../rows/record.ts";

export type { TypeExpression } from "../types.ts";

/** An obligation as the gate writes it: `optional` is always spelled out; `module` only where a theorem has one place. */
export type AuditObligation = Required<Omit<SharedObligation, "module">> & Pick<SharedObligation, "module">;

/**
 * The request as the gate builds it: the shared format of src/types.ts with every list present.
 * An absent conjunction is null here and is left out of the file.
 */
export type AuditRequest = Required<Omit<SharedRequest, "obligations">> & { readonly obligations: readonly AuditObligation[] };

/** What both gates know about the compiled tree. */
export type RequestContext = {
  /** Every module the gate compiled, sorted. */
  readonly componentModules: readonly string[];
  /** The modules of frozen files. Those the gate did not compile are dropped. */
  readonly frozenModules: readonly string[];
  /** The constants under the keyword lines of Spec.lean, whose compiled doc strings the gate compares. */
  readonly docConstants: readonly string[];
};

export const FALSE_AS_WRITTEN = "Factory.FalseAsWritten";
export const NEVER = "Factory.Machine.Never";
export const SOMETIMES = "Factory.Machine.Sometimes";
const BRIDGE_MODULE = "Bridge";
const SPEC_MODULE = "Spec";
/** The module that must declare everything model.json names: the file a person reads as "the model". */
export const MODEL_MODULE = "Model";

export function goalId(goal: number): string {
  return `goal:${goal}`;
}
export function goalFalseId(goal: number): string {
  return `goal-false:${goal}`;
}
export function goalRefutedId(goal: number): string {
  return `goal-refuted:${goal}`;
}
/** The theorem a writer states when the implementation breaks a goal on a history Lean checked. */
export function goalRefutedTheorem(goalTheorem: string): string {
  return `${goalTheorem}_refuted`;
}
export function decidesId(goal: number): string {
  return `decides:${goal}`;
}
export function rowId(k: number): string {
  return `row:${k}`;
}
export const FORBIDS = "Factory.Forbids";
export const ALLOWED_UP_TO = "Factory.AllowedUpTo";
export const DECIDES = "Factory.Decides";
export const BOTH = "Factory.both";
export const CHECK_WORLD = "Check.World";

/** The checks of the goals rows clear, together: `Check.ok1`, or `Factory.both Check.World R Check.ok1 (…)`. */
export function bothExpression(goals: readonly number[], responseType: string): TypeExpression {
  const [first, ...rest] = goals;
  if (rest.length === 0) return `Check.ok${first ?? ""}`;
  return { app: [BOTH, CHECK_WORLD, responseType, `Check.ok${first ?? ""}`, bothExpression(rest, responseType)] };
}

/**
 * The rows obligations, from the frozen rows and the manifest only. Per goal rows clear,
 * `decides:<n>`: the theorem `Check.goal<n>`, declared in module Check, with the statement
 * `Factory.Decides H Check.World C R H.State H.init H.step Check.World.calls Check.allowed Check.ok<n>
 * <goal statement>`. Per frozen row Lean decided and the answer agrees with, `row:<k>`: the theorem
 * `Rows.row_<k>`, declared in module Rows, forbidden by the goal its hint names, or allowed up to
 * `Rows.bound` meeting the checks of every goal rows clear. Which of the two is the person's frozen
 * answer: a goal changed after the freeze fails the row. A goal approved without rows gets none.
 */
export function rowsObligations(manifest: Manifest, rows: FrozenRows): AuditObligation[] {
  const H = manifest.implementationType;
  const C = rows.callType;
  const R = rows.responseType;
  const fields = [`${H}.State`, `${H}.init`, `${H}.step`];
  const rowed = rowedGoals(manifest.goals.map((goal) => goal.id), rows);
  const obligations: AuditObligation[] = manifest.goals
    .filter((goal) => rowed.includes(goal.id))
    .map((goal) => ({
      id: decidesId(goal.id),
      theorem: `${CHECK_MODULE}.goal${goal.id}`,
      type: { app: [DECIDES, H, CHECK_WORLD, C, R, ...fields, `${CHECK_WORLD}.calls`, "Check.allowed", `Check.ok${goal.id}`, goal.statement] },
      optional: false,
      module: CHECK_MODULE,
    }));
  for (const { row, prove } of rowsToProve(manifest, rows)) {
    const calls = `${ROWS_MODULE}.calls_${row.id}`;
    const answers = `${ROWS_MODULE}.answers_${row.id}`;
    const statement = prove.verdict === "forbidden" ? manifest.goals.find((goal) => goal.id === prove.goal)?.statement : undefined;
    const type: TypeExpression =
      prove.verdict === "forbidden"
        ? { app: [FORBIDS, H, C, R, ...fields, statement ?? `Spec.Goal${prove.goal}`, calls, answers] }
        : { app: [ALLOWED_UP_TO, H, CHECK_WORLD, C, R, ...fields, `${CHECK_WORLD}.calls`, "Check.allowed", bothExpression(rowed, R), `${ROWS_MODULE}.bound`, calls, answers] };
    obligations.push({ id: rowId(row.id), theorem: rowTheorem(row.id), type, optional: false, module: ROWS_MODULE });
  }
  return obligations;
}
export function wrongId(name: string): string {
  return `wrong:${name}`;
}
export function observedGoalId(goal: number): string {
  return `observed:goal:${goal}`;
}
export function observedBrokenId(goal: number): string {
  return `observed:goal-broken:${goal}`;
}
/** The module of the writer's proofs about the observed step; its theorems have fixed names, like a certificate's. */
export const OBSERVED_PROOFS_MODULE = "ObservedProofs";
export function observedTheorem(goal: number): string {
  return `${OBSERVED_PROOFS_MODULE}.goal${goal}`;
}
export function observedBrokenTheorem(goal: number): string {
  return `${OBSERVED_PROOFS_MODULE}.goal${goal}_broken`;
}
export function answerNoId(question: string, without: string | null): string {
  return `answer-no:${question}:${without ?? "all"}`;
}
export function answerYesId(question: string, without: string | null): string {
  return `answer-yes:${question}:${without ?? "all"}`;
}

export function declaredId(constant: string): string {
  return `declared:${constant}`;
}

/** The theorem a writer states when a goal is false for any code: the goal's own theorem name with `_false` added. */
export function goalFalseTheorem(goalTheorem: string): string {
  return `${goalTheorem}_false`;
}

function unique(names: readonly string[]): string[] {
  return [...new Set(names)];
}

function common(context: RequestContext): Pick<AuditRequest, "componentModules" | "frozenModules" | "kitModulePrefix" | "allowedAxioms" | "docs" | "importRules"> {
  const modules = [...context.componentModules].sort(compareCodeUnits);
  const compiled = new Set(modules);
  return {
    componentModules: modules,
    frozenModules: unique(context.frozenModules).filter((name) => compiled.has(name)).sort(compareCodeUnits),
    kitModulePrefix: KIT_MODULE_PREFIX,
    allowedAxioms: [...ALLOWED_AXIOMS],
    docs: unique(context.docConstants).sort(compareCodeUnits),
    // The bridge is the design proof: it may reach the frozen statements and nothing a writer wrote.
    importRules: compiled.has(BRIDGE_MODULE) ? [{ module: BRIDGE_MODULE, mayImport: compiled.has(SPEC_MODULE) ? [SPEC_MODULE] : [] }] : [],
  };
}

/**
 * The proof gate's request. Obligations, in this order: `top`; for each goal `goal:<id>` and the
 * optional `goal-false:<id>` and `goal-refuted:<id>`; `bridge` when the manifest names one;
 * `wrong:<name>` per wrong version; and, when approval.json holds rows, `decides:<n>` per goal rows
 * clear and `row:<k>` per row the gate decides again (`rowsObligations`). A wrong version whose goal
 * the manifest does not have gets no obligation (wrong.json's reader refuses such a file before
 * this is called). Check may import Spec only, and Rows Spec and Check only.
 */
export function proofRequest(manifest: Manifest, wrong: WrongVersions, context: RequestContext, rows: FrozenRows | null = null): AuditRequest {
  const obligations: AuditObligation[] = [{ id: "top", theorem: manifest.top.theorem, type: { app: [manifest.top.statement, manifest.implementation] }, optional: false }];
  for (const goal of manifest.goals) {
    obligations.push({ id: goalId(goal.id), theorem: goal.theorem, type: { app: [goal.statement, manifest.implementation] }, optional: false });
    obligations.push({ id: goalFalseId(goal.id), theorem: goalFalseTheorem(goal.theorem), type: { app: [FALSE_AS_WRITTEN, manifest.implementationType, goal.statement] }, optional: true });
    obligations.push({ id: goalRefutedId(goal.id), theorem: goalRefutedTheorem(goal.theorem), type: { not: { app: [goal.statement, manifest.implementation] } }, optional: true });
  }
  if (manifest.bridge !== null) obligations.push({ id: "bridge", theorem: manifest.bridge.theorem, type: manifest.bridge.statement, optional: false });
  for (const entry of wrong.wrong) {
    const goal = manifest.goals.find((candidate) => candidate.id === entry.goal);
    if (goal === undefined) continue;
    obligations.push({ id: wrongId(entry.name), theorem: entry.theorem, type: { not: { app: [goal.statement, entry.implementation] } }, optional: false });
  }
  if (rows !== null) obligations.push(...rowsObligations(manifest, rows));
  const base = common(context);
  const compiled = new Set(base.componentModules);
  const rowRules = [
    ...(compiled.has(CHECK_MODULE) ? [{ module: CHECK_MODULE, mayImport: compiled.has(SPEC_MODULE) ? [SPEC_MODULE] : [] }] : []),
    ...(compiled.has(ROWS_MODULE) ? [{ module: ROWS_MODULE, mayImport: [SPEC_MODULE, CHECK_MODULE].filter((name) => compiled.has(name)) }] : []),
  ];
  return {
    ...base,
    importRules: [...base.importRules, ...rowRules],
    obligations,
    // Every constant of the approved statements, and every call and answer a decided row names:
    // each must be declared in a frozen module and mean only frozen, kit and toolchain things.
    specConstants: unique([
      manifest.implementationType,
      manifest.top.statement,
      ...manifest.goals.map((goal) => goal.statement),
      ...(manifest.bridge === null ? [] : [manifest.bridge.statement]),
      ...(rows === null ? [] : rowConstructors(rows, rowsToProve(manifest, rows))),
    ]),
    // The proof gate places no constant of a written module: the theorems are held to component modules by the auditor itself.
    declaredIn: [],
    conjunction: { of: manifest.top.statement, parts: manifest.goals.map((goal) => goal.statement) },
  };
}

/**
 * Every constant model.json names, each once, in the order: state, event, the full machine, each
 * switch's machine, each question's predicate. model.json is not frozen, so without this a
 * certificate could be about a machine or a predicate declared in a file nobody reads as the model.
 */
export function modelConstants(model: ModelFile): string[] {
  return unique([model.state, model.event, model.machine, ...model.switches.map((entry) => entry.machine), ...model.questions.map((question) => question.bad)]);
}

/** Every (question, removed switch) pair the evidence gate answers: per question the full machine first, then each switch in model.json's order. */
export function answerSlots(model: ModelFile): { question: string; without: string | null; machine: string; bad: string }[] {
  return model.questions.flatMap((question) => [
    { question: question.id, without: null, machine: model.machine, bad: question.bad },
    ...model.switches.map((entry) => ({ question: question.id, without: entry.id, machine: entry.machine, bad: question.bad })),
  ]);
}

/**
 * The evidence gate's request: per answer slot two optional obligations, `answer-no:<q>:<w>` and
 * `answer-yes:<q>:<w>`, about the theorems `answer_no` and `answer_yes` of the slot's certificate
 * module. Each theorem must be declared in that module itself, so the answer is in the file its
 * name points to and no other certificate file holds it. The statements are built from model.json
 * and from nothing else: evidence.json is the search tool's claim and is never read. The model's
 * own constants are the claim itself, so they are no spec constants; each must be declared in
 * module `Model` (`declared:<constant>`).
 */
export function evidenceRequest(model: ModelFile, context: RequestContext): AuditRequest {
  const obligations: AuditObligation[] = [];
  for (const slot of answerSlots(model)) {
    const module = certificateModule(slot.question, slot.without);
    const about = [model.state, model.event, slot.machine, slot.bad];
    obligations.push({ id: answerNoId(slot.question, slot.without), theorem: `${module}.answer_no`, type: { app: [NEVER, ...about] }, optional: true, module });
    obligations.push({ id: answerYesId(slot.question, slot.without), theorem: `${module}.answer_yes`, type: { app: [SOMETIMES, ...about] }, optional: true, module });
  }
  const declaredIn: AuditDeclaredIn[] = modelConstants(model).map((constant) => ({ constant, module: MODEL_MODULE }));
  return { ...common(context), obligations, specConstants: [], declaredIn, conjunction: null };
}

/**
 * The connect gate's request. Per goal of factory.json, in order: `observed:goal:<n>`, the theorem
 * ObservedProofs.goal<n> with exactly the statement `<goal statement> Observed.handler`; and the
 * optional `observed:goal-broken:<n>`, ObservedProofs.goal<n>_broken with `Not (<goal statement>
 * Observed.handler)`. Both must be declared in module ObservedProofs. The names come from
 * factory.json and from the kit, never from a proof file. Observed.handler must be declared in
 * module Observed, the file the `observed` check holds to connect/observed.json byte for byte, and
 * Observed may import Spec only.
 */
export function connectRequest(manifest: Manifest, context: RequestContext): AuditRequest {
  const obligations: AuditObligation[] = [];
  for (const goal of manifest.goals) {
    obligations.push({ id: observedGoalId(goal.id), theorem: observedTheorem(goal.id), type: { app: [goal.statement, OBSERVED_HANDLER] }, optional: false, module: OBSERVED_PROOFS_MODULE });
    obligations.push({ id: observedBrokenId(goal.id), theorem: observedBrokenTheorem(goal.id), type: { not: { app: [goal.statement, OBSERVED_HANDLER] } }, optional: true, module: OBSERVED_PROOFS_MODULE });
  }
  const base = common(context);
  const compiled = new Set(base.componentModules);
  const observedRule = compiled.has(OBSERVED_MODULE) ? [{ module: OBSERVED_MODULE, mayImport: compiled.has(SPEC_MODULE) ? [SPEC_MODULE] : [] }] : [];
  return {
    ...base,
    importRules: [...base.importRules, ...observedRule],
    obligations,
    // The goals and the handler type are the approved statements here too.
    specConstants: unique([manifest.implementationType, ...manifest.goals.map((goal) => goal.statement)]),
    declaredIn: [{ constant: OBSERVED_HANDLER, module: OBSERVED_MODULE }],
    conjunction: null,
  };
}

export function requestFor(gate: GateName, manifest: Manifest, wrong: WrongVersions, model: ModelFile | null, context: RequestContext, rows: FrozenRows | null = null): AuditRequest | null {
  if (gate === "proof") return proofRequest(manifest, wrong, context, rows);
  if (gate === "connect") return connectRequest(manifest, context);
  return model === null ? null : evidenceRequest(model, context);
}

/** One line the auditor must print: its id, or for an optional obligation either of two ids. */
export type ExpectedLine = { readonly present: string; readonly absent: string | null };

/**
 * The lines the auditor prints for a request, in order. They depend on the request alone, except
 * that an optional obligation whose theorem is not declared prints `obligation-absent:<id>`.
 */
export function expectedLines(request: AuditRequest): ExpectedLine[] {
  const fixed = (id: string): ExpectedLine => ({ present: id, absent: null });
  return [
    fixed("request"),
    fixed("load"),
    ...request.obligations.map((obligation) => ({ present: `obligation:${obligation.id}`, absent: obligation.optional ? `obligation-absent:${obligation.id}` : null })),
    ...request.specConstants.map((constant) => fixed(`spec:${constant}`)),
    ...request.declaredIn.map((entry) => fixed(declaredId(entry.constant))),
    ...(request.conjunction === null ? [] : [fixed("conjunction")]),
    ...request.docs.map((constant) => fixed(`doc:${constant}`)),
    ...["imports", "closed-world", "replay", "flags", "tables"].map(fixed),
  ];
}

/** The request as the auditor reads it. An absent conjunction is left out; every other key is always written. */
export function renderRequest(request: AuditRequest): string {
  const { conjunction, ...rest } = request;
  return `${JSON.stringify(conjunction === null ? rest : { ...rest, conjunction }, null, 2)}\n`;
}
