// The goals and the wrong versions, each with the status the proof gate gave it.
//
// "proven" here means exactly: the proof verdict's own line for the goal says proven, and that
// verdict is green, or it is red only because some other theorem is not there. In every other case
// the goal is reported as unproven, with the reason. A status is never raised above what the gate
// wrote.
import type { GoalStatus, WrongVersion } from "../types.ts";
import { contradictedBy, whyUnused, type GateState } from "./gate-state.ts";
import { code, listOf, plural } from "./markdown.ts";
import type { ReportFacts } from "./report-input.ts";

function linesAreUsed(gate: GateState): gate is Extract<GateState, { state: "green" | "red" }> {
  return gate.state === "green" || (gate.state === "red" && gate.blocked === null);
}

/** The words for a line of the proof verdict that its own audit line contradicts, or null (see `contradictedBy`). */
function contradicted(gate: Extract<GateState, { verdict: unknown }>, obligation: string, says: string): string | null {
  return contradictedBy(gate.verdict, "proof", obligation, says);
}

/** The status of one goal and, when it is not proven, why. */
export function goalStatus(gate: GateState, id: number): { status: GoalStatus; why: string | null } {
  const listed = "verdict" in gate ? gate.verdict.goals.find((goal) => goal.id === id)?.status : undefined;
  if (linesAreUsed(gate)) {
    const against =
      listed === "proven"
        ? contradicted(gate, `goal:${id}`, listed)
        : listed === "false as written"
          ? contradicted(gate, `goal-false:${id}`, listed)
          : listed === "refuted for this implementation"
            ? contradicted(gate, `goal-refuted:${id}`, listed)
            : null;
    if (against !== null) return { status: "unproven", why: against };
    if (listed === "proven") return { status: "proven", why: null };
    if (listed === "false as written") return { status: "false as written", why: null };
    if (listed === "refuted for this implementation") return { status: listed, why: null };
    return { status: "unproven", why: listed === undefined ? "the proof verdict has no line for this goal" : "the proof gate lists it as unproven" };
  }
  const unused = whyUnused(gate, "proof") ?? "the proof verdict is not used";
  const itsLine = listed === undefined || listed === "unproven" ? "" : `; its line for this goal says ${listed}, and that does not count`;
  return { status: "unproven", why: `${unused}${itsLine}` };
}

/** Whether a wrong version is proven to break its goal and, when it is not, why. */
export function wrongStatus(gate: GateState, entry: WrongVersion): { provenWrong: boolean; why: string | null } {
  const listed = "verdict" in gate ? gate.verdict.wrong.find((candidate) => candidate.name === entry.name && candidate.goal === entry.goal)?.proven : undefined;
  if (linesAreUsed(gate)) {
    const against = listed === true ? contradicted(gate, `wrong:${entry.name}`, "proven wrong") : null;
    if (against !== null) return { provenWrong: false, why: against };
    if (listed === true) return { provenWrong: true, why: null };
    return { provenWrong: false, why: listed === undefined ? "the proof verdict has no line for this wrong version" : "the proof gate lists it as not proven wrong" };
  }
  const unused = whyUnused(gate, "proof") ?? "the proof verdict is not used";
  return { provenWrong: false, why: `${unused}${listed === true ? "; its line for this wrong version says proven, and that does not count" : ""}` };
}

/**
 * Whether the goals are a draft or frozen, and under which name. That the records are there is
 * taken from the existence of two files; neither is read. The name is never this report's own
 * reading: it is the proof gate's `approval` line, quoted whole, and only from a verdict whose
 * lines are used. So a freeze made as a draft shows as one, in the words the freeze was given.
 */
function approvalWords(report: ReportFacts): string {
  const frozen = code("frozen.sha256");
  const approval = code("approval.json");
  const { records } = report;
  if (records.frozen && records.approval) {
    const gate = report.proofGate;
    const line = linesAreUsed(gate) ? gate.verdict.checks.find((check) => check.id === "approval" && check.ok) : undefined;
    const unchanged = "whether the goal files are unchanged since is the proof gate's frozen check";
    if (line === undefined) return `The component holds ${frozen} and ${approval}. Under which name the goals were frozen is not repeated here: this report read neither file, and it has no proof verdict whose ${code("approval")} line it may use. The name is in ${approval}; ${unchanged}.`;
    return `The component holds ${frozen} and ${approval}. The proof gate's ${code("approval")} check reads ${code(line.detail)}. The freeze tool records the name it is given, so that line shows what was recorded, not that a person was asked. This report read neither file; ${unchanged}.`;
  }
  if (!records.frozen && !records.approval) return `These goals are a draft: the component holds no ${frozen} and no ${approval}, so no approval by a person is on record (step 5).`;
  return `The freeze records are incomplete: the component holds ${records.frozen ? frozen : approval} but not ${records.frozen ? approval : frozen}. No approval by a person can be read from that (step 5).`;
}

export function goalsSection(report: ReportFacts): string[] {
  const lines = ["## Goals", ""];
  if (!report.manifest.ok) return [...lines, `The goals cannot be listed: ${code("factory.json")} has problems (see the problems section).`];
  const manifest = report.manifest.value;
  const wrong = report.wrong.ok ? report.wrong.value.wrong : null;
  const counts: Record<GoalStatus, number> = { proven: 0, "false as written": 0, "refuted for this implementation": 0, unproven: 0 };

  lines.push("Each goal is the person's sentence above its Lean statement. Proven means the Lean version: Lean accepted a proof that the Lean implementation meets the Lean statement.", "", approvalWords(report), "");
  for (const goal of manifest.goals) {
    const { status, why } = goalStatus(report.proofGate, goal.id);
    counts[status] += 1;
    const sentence = report.spec.ok ? report.spec.value.goals.find((entry) => entry.number === goal.id)?.sentence : undefined;
    const words = sentence === undefined ? `(no sentence: ${code("Spec.lean")} has ${report.spec.ok ? `no line for goal ${goal.id}` : "problems"})` : code(sentence);
    lines.push(`- Goal ${goal.id}: **${status}**. ${words}`);
    lines.push(`  - Lean statement ${code(goal.statement)}, theorem ${code(goal.theorem)}.`);
    if (status === "false as written") lines.push("  - Lean checked that no implementation can meet this statement as it is written. The goal goes back to the person.");
    if (status === "refuted for this implementation") lines.push("  - Lean checked a history on which this implementation breaks the goal. The implementation goes back to the writer.");
    if (why !== null) lines.push(`  - Not proven: ${why}.`);
    // "No wrong version breaks it" is a finding about the goal, and only a usable verdict can support it.
    if (wrong === null || !linesAreUsed(report.proofGate)) continue;
    const breakers = wrong.filter((entry) => entry.goal === goal.id && wrongStatus(report.proofGate, entry).provenWrong).map((entry) => code(entry.name));
    lines.push(breakers.length > 0 ? `  - Proven to be broken by the wrong ${breakers.length === 1 ? "version" : "versions"} ${listOf(breakers)}.` : "  - No wrong version is proven to break this goal, so the goal may say nothing (step 8).");
  }
  const refuted = counts["refuted for this implementation"] > 0 ? `${counts["refuted for this implementation"]} refuted for this implementation, ` : "";
  lines.push("", `${plural(manifest.goals.length, "goal")}: ${counts.proven} proven, ${counts["false as written"]} false as written, ${refuted}${counts.unproven} unproven.`);
  return lines;
}

export function wrongVersionsSection(report: ReportFacts): string[] {
  const lines = ["## Wrong versions", ""];
  if (!report.wrong.ok) return [...lines, `The wrong versions cannot be listed: ${code("wrong.json")} has problems (see the problems section).`];
  const wrong = report.wrong.value.wrong;
  if (wrong.length === 0) return [...lines, `No wrong version is listed (${code("wrong.json")} is absent or empty), so nothing shows that a goal can fail.`];
  lines.push("Mistakes written on purpose. Each is meant to break one goal, shown by one concrete sequence of calls.", "");
  for (const entry of wrong) {
    const { provenWrong, why } = wrongStatus(report.proofGate, entry);
    const status = provenWrong ? "**proven wrong**" : "**not proven wrong**";
    lines.push(`- ${code(entry.name)}, meant to break goal ${entry.goal}: ${status}. The mistake: ${code(entry.mistake)}`);
    if (why !== null) lines.push(`  - Not proven wrong: ${why}.`);
  }
  return lines;
}
