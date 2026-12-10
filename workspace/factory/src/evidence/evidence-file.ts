// evidence.json: what the search tool claimed, one entry per question and machine. A record of
// claims for the report and for people; no verdict is read from it.
//
// The file has one byte form: canonical JSON and a final newline. The reader accepts only that
// form, which also rules out unknown keys, a key written twice and reordered entries.
import { join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import type { EvidenceAnswer, EvidenceFile } from "../types.ts";
import { stableStringify } from "../util/stable-json.ts";

export const EVIDENCE_FILE = "evidence.json";

export function renderEvidenceFile(file: EvidenceFile): string {
  return `${stableStringify(file)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function answerOf(value: unknown): EvidenceAnswer | null {
  if (!isRecord(value)) return null;
  const { question, without, answer, states, transitions, trace, certificate } = value;
  if (typeof question !== "string" || typeof certificate !== "string") return null;
  if (without !== null && typeof without !== "string") return null;
  if (answer === "no" && isCount(states) && isCount(transitions) && trace === null) {
    return { question, without, answer, states, transitions, trace: null, certificate };
  }
  if (answer === "yes" && states === null && transitions === null && Array.isArray(trace) && trace.every((event) => typeof event === "string")) {
    return { question, without, answer, states: null, transitions: null, trace: [...trace], certificate };
  }
  return null;
}

export function parseEvidenceFile(text: string): Result<EvidenceFile> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail([`${EVIDENCE_FILE} is not JSON`]);
  }
  if (!isRecord(json) || typeof json["component"] !== "string" || !Array.isArray(json["answers"])) {
    return fail([`${EVIDENCE_FILE} must hold a component name and a list of answers`]);
  }
  const answers: EvidenceAnswer[] = [];
  for (const [index, entry] of json["answers"].entries()) {
    const answer = answerOf(entry);
    if (answer === null) return fail([`${EVIDENCE_FILE}: answers[${index}] is not an answer ("no" with states and transitions, or "yes" with a trace)`]);
    answers.push(answer);
  }
  const file: EvidenceFile = { component: json["component"], answers };
  // Anything the fields above did not account for shows as a difference here.
  if (renderEvidenceFile(file) !== text) return fail([`${EVIDENCE_FILE} is not in the form the search tool writes; run evidence.ts again`]);
  return ok(file);
}

/** The evidence file of the component in `dir`, or null when it has none. */
export function readEvidenceFile(dir: string): Result<EvidenceFile | null> {
  const file = readTextFile(join(dir, EVIDENCE_FILE), EVIDENCE_FILE);
  if (file.kind === "absent") return ok(null);
  if (file.kind === "problem") return fail([file.problem]);
  return parseEvidenceFile(file.text);
}
