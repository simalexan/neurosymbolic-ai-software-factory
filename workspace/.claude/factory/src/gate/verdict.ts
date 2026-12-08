// The verdict and its two printed forms. Pure: the same checks give the same bytes.
import type { Check, GateName, Verdict, VerdictAnswer } from "../types.ts";
import { stableStringify } from "../util/stable-json.ts";
import { oneLine } from "./detail.ts";

/** The auditor cuts its own details at about 1500 characters; nothing the gate prints is longer than this. */
const DETAIL_LIMIT = 2000;
const ID_LIMIT = 300;

export type VerdictParts = {
  readonly component: string;
  readonly gate: GateName;
  readonly level: "standard" | "paranoid";
  readonly checks: readonly Check[];
  readonly goals: Verdict["goals"];
  readonly wrong: Verdict["wrong"];
  readonly answers: readonly VerdictAnswer[];
  /** Connect gate only; the verdict of the other two has no such key. */
  readonly observed?: NonNullable<Verdict["observed"]>;
  readonly lean: string;
  readonly inputs: string;
};

/** A check as it is printed and stored: an id and a detail of one line each. */
export function normalCheck(check: Check): Check {
  const detail = oneLine(check.detail, DETAIL_LIMIT);
  return { id: oneLine(check.id, ID_LIMIT), ok: check.ok, detail: detail === "" ? "(no detail)" : detail };
}

/** Green when there is at least one check and every check is ok. There is no other way to green. */
export function assembleVerdict(parts: VerdictParts): Verdict {
  const checks = parts.checks.map(normalCheck);
  const green = checks.length > 0 && checks.every((check) => check.ok);
  return {
    factory: 1,
    component: parts.component,
    gate: parts.gate,
    verdict: green ? "green" : "red",
    level: parts.level,
    checks,
    goals: parts.goals.map((goal) => ({ id: goal.id, status: goal.status })),
    wrong: parts.wrong.map((entry) => ({ name: entry.name, goal: entry.goal, proven: entry.proven })),
    answers: parts.answers.map((entry) => ({ question: entry.question, without: entry.without, answer: entry.answer })),
    ...(parts.gate === "connect" ? { observed: (parts.observed ?? []).map((entry) => ({ goal: entry.goal, status: entry.status })) } : {}),
    lean: parts.lean,
    inputs: parts.inputs,
  };
}

export function checkLine(check: Check): string {
  return `${check.ok ? "ok" : "FAIL"} ${check.id} ${check.detail}`;
}

/** What the gate prints: one line per check, in order, then the verdict line. */
export function verdictText(verdict: Verdict): string {
  return [...verdict.checks.map(checkLine), `VERDICT ${verdict.verdict}`].map((line) => `${line}\n`).join("");
}

/** What `--json` writes: canonical JSON and a final newline. */
export function verdictJson(verdict: Verdict): string {
  return `${stableStringify(verdict)}\n`;
}

/** The first failing check, the one to read; null for a green verdict. */
export function firstFailure(verdict: Verdict): Check | null {
  return verdict.checks.find((check) => !check.ok) ?? null;
}
