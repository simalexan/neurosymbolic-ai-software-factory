// Fixtures for the report tests: the bell component of tests/spec/fixtures with the files the
// later steps add, and verdicts as a gate would write them. Every verdict here is written by a
// test, not by a gate; the report cannot tell the difference, which is why these tests can exist.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { stableStringify } from "../../src/util/stable-json.ts";
import type { Check, ModelFile, Verdict, VerdictAnswer, WrongVersions } from "../../src/types.ts";
import { loadReportInput, type ReportInput } from "../../src/report/report-input.ts";
import { copyFixture, withTempDir, writeFiles } from "../component/helpers.ts";

export const INPUTS = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

export const WIRE = "the wire delivers calls in any order and any number of times.";
export const GENUINE = "a press arrives only if the button was really pressed.";
export const ATOMIC = "one call reads and writes the memory in a single step, and calls never overlap.";
export const GOAL_1 = "The bell rings at most once, however many times the press arrives.";
export const GOAL_2 = "The bell never rings if the button was never pressed.";

export const WRONG: WrongVersions = {
  wrong: [
    { name: "noDedupe", mistake: "forgets that the bell has rung", implementation: "Wrong.noDedupe", goal: 1, theorem: "Wrong.noDedupe_breaks_goal1" },
    { name: "noCheck", mistake: "rings on noise as well as on a press", implementation: "Wrong.noCheck", goal: 2, theorem: "Wrong.noCheck_breaks_goal2" },
  ],
};

/** Two questions, three switches. In GREEN_ANSWERS `dedupe` holds up Q1, `genuine` holds up Q2 and `log` holds up nothing. */
export const MODEL: ModelFile = {
  state: "Model.State",
  event: "Model.Event",
  machine: "Model.machine",
  bounds: ["one button and one bell", "the count of rings stops at two"],
  switches: [
    { id: "dedupe", kind: "rule", sentence: "the handler remembers that the bell has rung", machine: "Model.without_dedupe" },
    { id: "genuine", kind: "assumption", sentence: "a press arrives only if the button was really pressed", machine: "Model.without_genuine" },
    { id: "log", kind: "rule", sentence: "the handler writes a log line for every call", machine: "Model.without_log" },
  ],
  questions: [
    { id: "Q1", sentence: "Can the bell ring twice?", bad: "Model.Q1" },
    { id: "Q2", sentence: "Can the bell ring when the button was never pressed?", bad: "Model.Q2" },
  ],
};

export const GREEN_ANSWERS: readonly VerdictAnswer[] = [
  { question: "Q1", without: null, answer: "no" },
  { question: "Q1", without: "dedupe", answer: "yes" },
  { question: "Q1", without: "genuine", answer: "no" },
  { question: "Q1", without: "log", answer: "no" },
  { question: "Q2", without: null, answer: "no" },
  { question: "Q2", without: "dedupe", answer: "no" },
  { question: "Q2", without: "genuine", answer: "yes" },
  { question: "Q2", without: "log", answer: "no" },
];

function ok(id: string, detail: string): Check {
  return { id, ok: true, detail };
}

/** The checks of a gate run in which everything passed, in the gate's order. */
export function passingChecks(gate: "proof" | "evidence"): Check[] {
  const common = [
    ok("toolchain", "Lean 4.36.0, Lake 5.0.0"),
    ok("kit", "the kit matches kit.sha256"),
    ok("layout", "12 files, all allowed; lakefile.toml is the generated text"),
    ok("manifest", "factory.json and wrong.json parse"),
    ok("frozen", "4 frozen files match frozen.sha256"),
    ok("approval", "approved by a person: 2 goals, 4 frozen files"),
    ok("sentences", "2 goals and 3 assumptions agree with Spec.lean"),
    ok("scan", "no banned construct"),
    ok("table", "no table (neither connect/table.json nor Table.lean exists)"),
    ok("build", "built Component"),
  ];
  const audit =
    gate === "proof"
      ? [ok("obligation:top", "theorem Verdict.goals_hold"), ok("obligation:goal:1", "theorem Verdict.goal1"), ok("obligation:goal:2", "theorem Verdict.goal2"), ok("obligation:bridge", "theorem Bridge.holds")]
      : [ok("obligation:Q1_all", "theorem Certs.Q1_all.answer_no"), ok("declared:Model.machine", "declared in Model")];
  const tail = [ok("replay", "the kernel accepted every constant again"), ok("kernel", "leanchecker accepted every module"), ok("kernel-independent", "skipped (standard level)"), ok("frozen-after", "no input changed during the run")];
  const last =
    gate === "proof"
      ? [
          ok("goals", "2 of 2 goals proven"),
          ok("wrong-versions", "2 of 2 wrong versions proven wrong"),
          ok("rows", "4 of 4 rows decided again by Lean, each as answered at the freeze (allowed rows up to 4 calls); goal 1: 1 forbidden by it, rows 2 and 1 on either side of its line; goal 2: 1 forbidden by it, rows 4 and 3 on either side of its line; answered by a person"),
        ]
      : [ok("answers", "8 of 8 answers checked")];
  return [...common, ...audit, ...tail, ...last];
}

/** `checks` with the named ones failing, each with the given detail. */
export function failing(checks: readonly Check[], failures: Readonly<Record<string, string>>): Check[] {
  for (const id of Object.keys(failures)) if (!checks.some((check) => check.id === id)) throw new Error(`no check ${id} to fail`);
  return checks.map((check) => (Object.hasOwn(failures, check.id) ? { id: check.id, ok: false, detail: failures[check.id] ?? "" } : check));
}

export function proofVerdict(overrides: Partial<Verdict> = {}): Verdict {
  return {
    factory: 1,
    component: "bell",
    gate: "proof",
    verdict: "green",
    level: "standard",
    checks: passingChecks("proof"),
    goals: [
      { id: 1, status: "proven" },
      { id: 2, status: "proven" },
    ],
    wrong: [
      { name: "noDedupe", goal: 1, proven: true },
      { name: "noCheck", goal: 2, proven: true },
    ],
    answers: [],
    lean: "4.36.0",
    inputs: INPUTS,
    ...overrides,
  };
}

export function evidenceVerdict(overrides: Partial<Verdict> = {}): Verdict {
  return {
    factory: 1,
    component: "bell",
    gate: "evidence",
    verdict: "green",
    level: "standard",
    checks: passingChecks("evidence"),
    goals: [],
    wrong: [],
    answers: GREEN_ANSWERS,
    lean: "4.36.0",
    inputs: INPUTS.split("").reverse().join(""),
    ...overrides,
  };
}

export type Scenario = {
  /** Extra files of the component, by path. `wrong.json` and `model.json` are written from `wrong` and `model`. */
  files?: Readonly<Record<string, string>>;
  wrong?: WrongVersions | null;
  model?: ModelFile | null;
  /** A verdict to write, text to write as it is, "absent" to name a file that does not exist, or undefined to name none. */
  proof?: Verdict | string | "absent";
  evidence?: Verdict | string | "absent" | undefined;
  /** The same for the connect gate. */
  connect?: Verdict | string | "absent" | undefined;
  /** The lines of the observed re-run as text, "absent" to name a file that does not exist, or undefined to name none. */
  rerun?: string | "absent" | undefined;
};

export type Paths = { root: string; dir: string; proof: string; evidence: string | undefined; connect: string | undefined; rerun: string | undefined };

function verdictText(value: Verdict | string): string {
  return typeof value === "string" ? value : `${stableStringify(value)}\n`;
}

/**
 * Builds the bell component in a temp components folder, writes the verdict files next to it
 * (outside the component, as a gate does) and runs `body`.
 */
export function withScenario<T>(scenario: Scenario, body: (paths: Paths) => T): T {
  return withTempDir((top) => {
    const root = join(top, "components");
    const dir = copyFixture("bell", root);
    const files: Record<string, string> = { ...(scenario.files ?? {}) };
    const wrong = scenario.wrong === undefined ? WRONG : scenario.wrong;
    if (wrong !== null) files["wrong.json"] = `${JSON.stringify(wrong, null, 2)}\n`;
    if (scenario.model !== undefined && scenario.model !== null) files["model.json"] = `${JSON.stringify(scenario.model, null, 2)}\n`;
    writeFiles(dir, files);

    const proof = join(top, "proof.json");
    const proofValue = scenario.proof ?? proofVerdict();
    if (proofValue !== "absent") writeFileSync(proof, verdictText(proofValue));
    let evidence: string | undefined;
    if (scenario.evidence !== undefined) {
      evidence = join(top, "evidence.json");
      if (scenario.evidence !== "absent") writeFileSync(evidence, verdictText(scenario.evidence));
    }
    let connect: string | undefined;
    if (scenario.connect !== undefined) {
      connect = join(top, "connect.json");
      if (scenario.connect !== "absent") writeFileSync(connect, verdictText(scenario.connect));
    }
    let rerun: string | undefined;
    if (scenario.rerun !== undefined) {
      rerun = join(top, "rerun.txt");
      if (scenario.rerun !== "absent") writeFileSync(rerun, scenario.rerun);
    }
    return body({ root, dir, proof, evidence, connect, rerun });
  });
}

/** The report input of a scenario, read from disk the way the bin reads it. */
export function inputOf(scenario: Scenario): ReportInput {
  return withScenario(scenario, (paths) => loadReportInput(paths.dir, "bell", { proof: paths.proof, evidence: paths.evidence, connect: paths.connect, rerun: paths.rerun }));
}

/** The lines of `text` from the heading `title` up to the next heading of the same level. */
export function section(text: string, title: string): string[] {
  const lines = text.split("\n");
  const start = lines.indexOf(title);
  if (start === -1) throw new Error(`the report has no section ${title}`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start, next === -1 ? lines.length : next);
}

export const SECTIONS = ["## Verdicts", "## Goals", "## Behaviour the person checked", "## Wrong versions", "## Trust list", "## Answers in the model", "## What holds up each answer", "## What was not checked"];
