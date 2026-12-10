// Everything a report is built from, read once: the component's own files and the verdict files.
// Nothing else goes in. No agent's sentence, no log, no file outside the component folder except
// the verdict files named on the command line and the lines of the observed re-run that
// `make report` ran itself.
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { readManifest, readModelFile, readWrongVersions, type Result } from "../component/manifest.ts";
import { contractCoverage, type ContractCoverage } from "../connect/contracts.ts";
import { ALPHA_APPROVAL, checkObservedBytes, readAlphaApproval } from "../connect/observed-check.ts";
import { OBSERVED_JSON, type ObservedFile } from "../connect/observed-format.ts";
import { OBSERVED_LEAN } from "../connect/observed-lean.ts";
import { checkTable, readBytes, type TableCheck } from "../connect/table-check.ts";
import { FROZEN_FILE } from "../frozen/frozen-file.ts";
import type { ParsedSpec } from "../spec/parse-spec.ts";
import { readSpec } from "../spec/read-spec.ts";
import { checkSentences } from "../spec/sentences.ts";
import type { Manifest, ModelFile, WrongVersions } from "../types.ts";
import { connectGateState, evidenceGateState, proofGateState, type GateState } from "./gate-state.ts";
import { readRerunFile, type RerunRead } from "./rerun-file.ts";
import { readVerdictFile, type VerdictRead } from "./verdict-file.ts";

/** The observed step of the component's files: what the connect gate's `observed` check reads, read the same way. */
export type ObservedTie = {
  /** Whether connect/observed.json or Observed.lean is in the folder: the component ties its goals to production's observed step. */
  readonly present: boolean;
  /** The parsed connect/observed.json, or null when it is missing or not valid. */
  readonly file: ObservedFile | null;
  /** The approved abstraction, from connect/alpha.sha256, or null. */
  readonly approval: { readonly sha256: string; readonly path: string } | null;
  /** What the `observed` check would fail on now; empty when it would pass. */
  readonly problems: string[];
};

export type ReportInput = {
  component: string;
  manifest: Result<Manifest>;
  spec: Result<ParsedSpec>;
  /** What the sentences check found: goals.md and world.md against Spec.lean and factory.json. */
  sentenceProblems: string[];
  wrong: Result<WrongVersions>;
  /** `value` is null when the component has no model.json. */
  model: Result<ModelFile | null>;
  /** Null when Spec.lean could not be read, so there are no assumptions to list tests for. */
  contracts: ContractCoverage | null;
  table: TableCheck;
  /** Whether the two records freeze.ts writes exist. Existence only: the report reads neither. */
  records: { frozen: boolean; approval: boolean };
  observed: ObservedTie;
  proof: VerdictRead;
  evidence: VerdictRead;
  connect: VerdictRead;
  rerun: RerunRead;
};

/** The paths of the report's sources outside the component folder; undefined means none was named. */
export type ReportSources = { proof: string; evidence?: string | undefined; connect?: string | undefined; rerun?: string | undefined };

export const APPROVAL_FILE = "approval.json";

function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** The input with what each verdict may be used for worked out once. Every section reads this. */
export type ReportFacts = ReportInput & { proofGate: GateState; evidenceGate: GateState; connectGate: GateState };

function bytesOrProblem(dir: string, path: string, problems: string[]): Uint8Array | null {
  const file = readBytes(join(dir, path), path);
  if (file.kind === "problem") problems.push(file.problem);
  return file.kind === "bytes" ? file.bytes : null;
}

/** Reads the observed step of the component in `dir` as the connect gate's `observed` check does. */
export function readObservedTie(dir: string, manifest: Result<Manifest>): ObservedTie {
  const problems: string[] = [];
  const json = bytesOrProblem(dir, OBSERVED_JSON, problems);
  const lean = bytesOrProblem(dir, OBSERVED_LEAN, problems);
  const alpha = bytesOrProblem(dir, ALPHA_APPROVAL, problems);
  const present = json !== null || lean !== null || problems.length > 0;
  if (!present) return { present, file: null, approval: null, problems: [] };
  const approval = readAlphaApproval(alpha);
  const checked = checkObservedBytes(json, lean, alpha, manifest.ok ? manifest.value.implementationType : null);
  problems.push(...checked.problems);
  if (manifest.ok && !manifest.value.frozen.includes(ALPHA_APPROVAL)) problems.push(`factory.json does not freeze ${ALPHA_APPROVAL}: the person approves the abstraction at /freeze, with the goals`);
  return { present, file: checked.observed, approval: typeof approval === "string" ? null : approval, problems: [...new Set(problems)] };
}

/** Reads the component in `dir` and the files `sources` names. */
export function loadReportInput(dir: string, component: string, sources: ReportSources): ReportInput {
  const spec = readSpec(dir);
  const manifest = readManifest(dir);
  const observed = readObservedTie(dir, manifest);
  return {
    component,
    manifest,
    spec,
    sentenceProblems: checkSentences(dir).problems,
    wrong: readWrongVersions(dir),
    model: readModelFile(dir),
    contracts: spec.ok ? contractCoverage(dir, spec.value.assumptions) : null,
    table: checkTable(dir),
    records: { frozen: exists(join(dir, FROZEN_FILE)), approval: exists(join(dir, APPROVAL_FILE)) },
    observed,
    proof: readVerdictFile(sources.proof, { component, gate: "proof" }),
    evidence: readVerdictFile(sources.evidence, { component, gate: "evidence" }),
    connect: readVerdictFile(sources.connect, { component, gate: "connect" }),
    rerun: readRerunFile(sources.rerun, observed.file),
  };
}

/** The problems of the files both gates check before they build: the manifest, the wrong versions, the Spec and its sentences. */
function checkedByBothGates(input: ReportInput): string[] {
  return [...(input.manifest.ok ? [] : input.manifest.problems), ...(input.spec.ok ? [] : input.spec.problems), ...input.sentenceProblems, ...(input.wrong.ok ? [] : input.wrong.problems)];
}

export function withGateStates(input: ReportInput): ReportFacts {
  const common = new Set(checkedByBothGates(input)).size;
  const model = input.model.ok ? 0 : input.model.problems.length;
  return {
    ...input,
    proofGate: proofGateState(input.proof, input.manifest.ok ? input.manifest.value : null, input.wrong.ok ? input.wrong.value : null, common),
    evidenceGate: evidenceGateState(input.evidence, input.model.ok ? input.model.value : undefined, common + model),
    connectGate: connectGateState(input.connect, input.manifest.ok ? input.manifest.value : null, input.observed.present, common + input.observed.problems.length),
  };
}

/**
 * Every problem of the component's own files, each once, in a fixed order. The contract tests,
 * the table and the observed step come last: no gate reads the first, a stale table leaves the
 * proofs what they were, and the observed step is the connect gate's alone, so none of them makes
 * a proof or evidence verdict stale.
 */
export function fileProblems(input: ReportInput): string[] {
  const all = [
    ...checkedByBothGates(input),
    ...(input.model.ok ? [] : input.model.problems),
    ...(input.contracts?.problems ?? []),
    ...(input.table.ok ? [] : input.table.problems),
    ...input.observed.problems,
  ];
  return [...new Set(all)];
}
