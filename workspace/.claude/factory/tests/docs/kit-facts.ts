// What the kit really holds, read from the kit itself: the goals of the workspace makefile, the
// tools under bin/, the checks the gate runs and the lines the auditor prints, the files a
// component may hold, and the words the tools print. The documents are held to these, so a goal,
// a tool or a check that is renamed fails a test.
//
// HOW EACH FACT IS READ.
// - make goals: the lines of the makefile that `make help` prints (`<goal>: ... ## <help>`).
// - tools: the *.ts files under bin/.
// - the gate's checks: one run of the real gate, in process, over an empty starter component and
//   with an empty ELAN_HOME. The gate then compiles nothing and starts no Lean, and still prints
//   every check in its order.
// - the auditor's lines: `expectedLines` over the requests the gate's own code builds for the
//   template component.
// - component files: `classifyPath`, the closed world of a component folder.
//
// WHAT IS STILL A LIST. QUOTED_OUTPUT names the lines of the tools that the documents quote. A
// line a document quotes that is not on the list is held to nothing. OUTSIDE_THE_KIT names the
// few files the documents mention that no part of the kit can vouch for.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classifyPath, IGNORED_BUILD_FILE, refusal } from "../../src/component/closed-world.ts";
import { parseManifest, parseModelFile, parseWrongVersions } from "../../src/component/manifest.ts";
import { connectRequest, evidenceRequest, expectedLines, proofRequest, type AuditRequest } from "../../src/gate/audit-request.ts";
import { defaultPaths, runGate } from "../../src/gate/run-gate.ts";
import { verdictText } from "../../src/gate/verdict.ts";
import { BUNDLE_SPEC, bundleFolder } from "../../src/readback/bundle.ts";
import { readingFile, readingsFolder } from "../../src/readback/readings.ts";
import { createComponent } from "../../src/scaffold/starter.ts";
import { TEMPLATE_DIR } from "../../src/scaffold/templates.ts";
import type { GateName, Verdict } from "../../src/types.ts";
import { compareCodeUnits } from "../../src/util/paths.ts";
import { fill } from "./doc-rules.ts";
import { BELL_ROWS } from "../rows/samples.ts";

/** .claude/factory */
export const KIT = join(import.meta.dirname, "..", "..");
/** The workspace: the folder that holds .claude/, components/ and the makefile. */
export const WORKSPACE = join(KIT, "..", "..");
/** The repository root, where FACTORY.md is. */
export const REPO = join(WORKSPACE, "..");

export type Goal = {
  readonly name: string;
  /** The text after `## `, as `make help` prints it. */
  readonly help: string;
  /** The help text starts with `COMPONENT=`: the goal refuses to run without a component. */
  readonly needsComponent: boolean;
  /** The recipe starts make again, so `make -n` would run it. */
  readonly recursive: boolean;
};

/** The goals `make help` lists, in the order of the makefile. Pure. */
export function parseMakeGoals(makefile: string): Goal[] {
  const lines = makefile.split("\n");
  const goals: Goal[] = [];
  lines.forEach((line, index) => {
    const match = /^([a-zA-Z_-]+):.*## (.*)$/.exec(line);
    if (match === null) return;
    const recipe: string[] = [];
    for (let next = index + 1; next < lines.length && (lines[next] ?? "").startsWith("\t"); next += 1) recipe.push(lines[next] ?? "");
    const help = match[2] ?? "";
    goals.push({ name: match[1] ?? "", help, needsComponent: help.startsWith("COMPONENT="), recursive: recipe.some((step) => step.includes("$(MAKE)")) });
  });
  return goals;
}

/** The variables the makefile takes from the command line: read with `$(value X)` or given a default with `X ?=`. Pure. */
export function parseMakeVariables(makefile: string): string[] {
  const names = new Set<string>();
  for (const match of makefile.matchAll(/\$\(value ([A-Z_]+)\)/g)) names.add(match[1] ?? "");
  for (const match of makefile.matchAll(/^([A-Z_]+) \?=/gm)) names.add(match[1] ?? "");
  return [...names].sort(compareCodeUnits);
}

export function makefileText(): string {
  return readFileSync(join(WORKSPACE, "makefile"), "utf8");
}

/** The tools under bin/, by name without `.ts`. */
export function bins(): string[] {
  return readdirSync(join(KIT, "bin"))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => name.slice(0, -".ts".length))
    .sort(compareCodeUnits);
}

export function binSource(bin: string): string {
  return readFileSync(join(KIT, "bin", `${bin}.ts`), "utf8");
}

/**
 * The verdict of one gate from a real run over a component that holds two empty files.
 * ELAN_HOME is an empty folder, so the toolchain check fails before anything is started, the
 * build is not run, and the run takes a few milliseconds.
 */
function starterVerdict(gate: GateName): Verdict {
  const root = mkdtempSync(join(tmpdir(), "factory-docs-"));
  try {
    const components = join(root, "components");
    mkdirSync(components);
    mkdirSync(join(root, "elan"));
    const created = createComponent(components, "starter");
    if (!created.ok) throw new Error(`the starter component could not be made: ${created.problem}`);
    const paths = { ...defaultPaths(components), transient: join(root, "transient"), elanHome: join(root, "elan") };
    return runGate({ gate, component: "starter", paranoid: false, keep: false }, paths).verdict;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** The ids of the checks one gate prints, in its order. */
export function gateCheckIds(gate: GateName): string[] {
  return starterVerdict(gate).checks.map((check) => check.id);
}

/** Both colours of a verdict. The compiler refuses this value when the type gains or loses one. */
const COLOURS = { green: true, red: true } satisfies Record<Verdict["verdict"], true>;

/** The verdict line of each colour, as the gate's own code prints it. */
export function verdictLines(): string[] {
  const verdict = starterVerdict("proof");
  return (Object.keys(COLOURS) as Verdict["verdict"][]).map((colour) => verdictText({ ...verdict, verdict: colour }).trimEnd().split("\n").at(-1) ?? "");
}

function templateText(path: string): string {
  return readFileSync(join(TEMPLATE_DIR, path), "utf8");
}

function valueOf<T>(result: { ok: true; value: T } | { ok: false; problems: string[] }, what: string): T {
  if (!result.ok) throw new Error(`${what} of the templates could not be read: ${result.problems.join("; ")}`);
  return result.value;
}

/** The two requests the gate would send to the auditor for the template component, built by the gate's own code. */
function templateRequests(): { proof: AuditRequest; evidence: AuditRequest; names: { wrong: string[]; questions: string[]; switches: string[] } } {
  const manifest = valueOf(parseManifest(templateText("factory.json"), null), "factory.json");
  const wrong = valueOf(parseWrongVersions(templateText("wrong.json"), manifest.goals.map((goal) => goal.id)), "wrong.json");
  const model = valueOf(parseModelFile(templateText("model.json")), "model.json");
  const context = { componentModules: ["Bridge", "Check", "Impl", "Model", "Proofs", "Rows", "Spec", "Verdict", "Wrong"], frozenModules: ["Spec"], docConstants: [manifest.top.statement] };
  return {
    // The template's goals cleared through rows: the sample rows of the fast tests stand for the ones a freeze would hold.
    proof: proofRequest(manifest, wrong, context, BELL_ROWS),
    evidence: evidenceRequest(model, context),
    names: { wrong: wrong.wrong.map((entry) => entry.name), questions: model.questions.map((question) => question.id), switches: model.switches.map((entry) => entry.id) },
  };
}

/** `spec:Spec.Goal1` as `spec:<constant>`: the kind of an auditor line, with its one varying part named. */
function kindOf(id: string): string {
  if (id.startsWith("obligation:")) return "obligation:<id>";
  for (const prefix of ["spec:", "declared:", "doc:"]) if (id.startsWith(prefix)) return `${prefix}<constant>`;
  return id;
}

/** The kinds of line the auditor prints, in its order, for a request that asks for everything either gate asks for. */
export function auditLineKinds(): string[] {
  const { proof, evidence } = templateRequests();
  const both: AuditRequest = { ...proof, obligations: [...proof.obligations, ...evidence.obligations], declaredIn: evidence.declaredIn };
  const kinds: string[] = [];
  for (const line of expectedLines(both)) {
    const kind = kindOf(line.present);
    if (kinds[kinds.length - 1] !== kind) kinds.push(kind);
  }
  return kinds;
}

/** The ids an `obligation:<id>` line can carry, with their varying parts named: `goal:<n>`, `wrong:<name>`, `answer-no:<question>:<switch or all>`, `observed:goal:<n>`. */
export function obligationIdForms(): string[] {
  const { proof, evidence, names } = templateRequests();
  const manifest = valueOf(parseManifest(templateText("factory.json"), null), "factory.json");
  const connect = connectRequest(manifest, { componentModules: ["Bridge", "Observed", "ObservedProofs", "Spec"], frozenModules: ["Spec"], docConstants: [] });
  const forms = new Set<string>();
  for (const obligation of [...proof.obligations, ...evidence.obligations, ...connect.obligations]) {
    const parts = obligation.id.split(":");
    const head = parts[0] ?? "";
    const rest = parts.slice(1).map((part) => {
      if (head === "row" && /^[0-9]+$/.test(part)) return "<k>";
      if (/^[0-9]+$/.test(part)) return "<n>";
      if (names.wrong.includes(part)) return "<name>";
      if (names.questions.includes(part)) return "<question>";
      if (part === "all" || names.switches.includes(part)) return "<switch or all>";
      return part;
    });
    forms.add([head, ...rest].join(":"));
  }
  return [...forms];
}

/** Where the reader bundle of `component` is written when the transient directory is `transient`, as read-back.ts computes it. */
export function bundlePath(component: string, transient: string): string {
  return join(bundleFolder(component, { FACTORY_TRANSIENT_DIR: transient }), BUNDLE_SPEC);
}

/** Where `read-back.ts save` writes the reading of goal `goal` of `component` when the transient directory is `transient`. */
export function readingPath(component: string, goal: number, transient: string): string {
  return join(readingsFolder(component, { FACTORY_TRANSIENT_DIR: transient }), readingFile(goal));
}

/** Files the documents name that lie outside what the kit can vouch for, each with what it is. */
export const OUTSIDE_THE_KIT: readonly { readonly pattern: RegExp; readonly what: string }[] = [
  { pattern: /^<transient>\/readings\/<component>\/answer\.txt$/, what: "the reader's whole answer, which the main session writes for read-back.ts save, outside readback/" },
  { pattern: /^Findings\/(?:<Name>|\*)\.lean$/, what: "a finding in the breaker's scratch folder" },
  { pattern: /^\.github\/workflows\/gates\.yml$/, what: "the CI workflow at the repository root, named as a file to look for" },
];

/** A component's folder in front of a path: as the documents write it, and as the tools print it. */
const COMPONENT_PREFIX = /^(?:components\/)?(?:<component>|<name>|bell)\//;
/** What a `*` or a `<placeholder>` in a path may stand for: a plain name, or the stem of a certificate. */
const STAND_INS: readonly string[] = ["x", "Q1_all"];
/**
 * Where a path that is not a component's may be found. The last one is the folder of a
 * component's tools/model.ts, from which its import line reaches the kit.
 */
const ROOTS: readonly string[] = [WORKSPACE, REPO, KIT, join(KIT, "lean"), TEMPLATE_DIR, join(WORKSPACE, "components", "x", "tools")];

/** Why a file name in a document is one nobody knows, or null when it is known. */
export function fileProblem(token: string): string | null {
  const bin = /^(?:\.claude\/factory\/bin\/)?([a-z][a-z0-9-]*)\.ts$/.exec(token);
  if (bin !== null && bins().includes(bin[1] ?? "")) return null;

  const path = token.replace(COMPONENT_PREFIX, "");
  const candidates = /[*<]/.test(path) ? STAND_INS.map((standIn) => path.replace(/\*|<[^<>]+>/g, standIn)) : [path];
  if (candidates.some((candidate) => classifyPath(candidate) !== null)) return null;
  // What a component folder may not hold, or holds unread, is named by the closed world itself.
  if (path === IGNORED_BUILD_FILE) return null;
  if ((path === "lakefile.lean" || path === "lean-toolchain") && !refusal(path).startsWith("unknown file")) return null;

  if (!/[*<]/.test(token) && ROOTS.some((root) => existsSync(join(root, token)))) return null;
  // The reader bundle and the readings are where read-back.ts itself puts them.
  const filled = fill(token, { transient: "/transient", component: "sample", N: "1" });
  if (filled === bundlePath("sample", "/transient") || filled === readingPath("sample", 1, "/transient")) return null;
  if (OUTSIDE_THE_KIT.some((entry) => entry.pattern.test(token))) return null;
  return `${token} is no file of a component, no tool, no file of the kit or the repository, and not on the list of files outside the kit`;
}

/**
 * Lines of the tools that the documents quote, each with the file whose text must hold it. `in`
 * is relative to the workspace. When a tool's wording changes, the entry fails; a document that
 * opens a code span with the same capital word and goes on differently is found by `misquoted`.
 * An entry that ends in a space or a bracket is the fixed start of a line whose rest varies.
 * The verdict lines are not here: `verdictLines` has the gate's own code print them.
 */
export const QUOTED_OUTPUT: readonly { readonly text: string; readonly in: string }[] = [
  { text: "verdict file: ", in: "makefile" },
  { text: "COMPONENT GATES green:", in: "makefile" },
  { text: "COMPONENT GATES red:", in: "makefile" },
  { text: "FINAL GATE green:", in: "makefile" },
  { text: "FINAL GATE red:", in: "makefile" },
  { text: "REPORT not written: the proof gate could not run, so there is no verdict to report", in: "makefile" },
  { text: "OBSERVED-RERUN pass", in: ".claude/factory/bin/observe.ts" },
  { text: "OBSERVED-RERUN fail", in: ".claude/factory/bin/observe.ts" },
  { text: "OBSERVE refused (", in: ".claude/factory/src/observe/run.ts" },
  { text: "ok observe ", in: ".claude/factory/src/observe/run.ts" },
  { text: "with no commit recorded", in: ".claude/factory/src/connect/observed-format.ts" },
  { text: "FAIL", in: ".claude/factory/src/gate/verdict.ts" },
  { text: "skipped (standard level)", in: ".claude/factory/src/gate/kernel-independent.ts" },
  { text: "not run: ", in: ".claude/factory/src/gate/detail.ts" },
  { text: "not established: the check ", in: ".claude/factory/src/gate/outcome.ts" },
  { text: "false as written", in: ".claude/factory/src/gate/outcome.ts" },
  { text: "unproven", in: ".claude/factory/src/gate/outcome.ts" },
  { text: "unchecked", in: ".claude/factory/src/gate/outcome.ts" },
  { text: "obligation-absent:", in: ".claude/factory/src/gate/audit-request.ts" },
  { text: "gate: no such component: ", in: ".claude/factory/bin/gate.ts" },
  { text: "BUILD ok", in: ".claude/factory/src/gate/dev-build.ts" },
  { text: "BUILD failed", in: ".claude/factory/src/gate/dev-build.ts" },
  { text: "BUILD not started: ", in: ".claude/factory/src/gate/dev-build.ts" },
  { text: "CHECK-SPEC pass", in: ".claude/factory/bin/check-spec.ts" },
  { text: "CHECK-SPEC fail (", in: ".claude/factory/bin/check-spec.ts" },
  { text: "READ-BACK clear: nothing blocks approval", in: ".claude/factory/src/readback/commands.ts" },
  { text: "READ-BACK blocked (", in: ".claude/factory/src/readback/commands.ts" },
  { text: "NO BUNDLE ", in: ".claude/factory/src/readback/commands.ts" },
  { text: "BUNDLE ", in: ".claude/factory/src/readback/commands.ts" },
  { text: "Bundle: ", in: ".claude/factory/src/readback/commands.ts" },
  { text: "REFUSED ", in: ".claude/factory/src/readback/commands.ts" },
  { text: "BLOCKED ", in: ".claude/factory/src/readback/blockers.ts" },
  { text: "; next: the ", in: ".claude/factory/src/readback/direction.ts" },
  { text: "compared by ", in: ".claude/factory/src/readback/blockers.ts" },
  { text: "FROZEN ", in: ".claude/factory/src/readback/freeze.ts" },
  { text: "THAWED ", in: ".claude/factory/src/readback/freeze.ts" },
  { text: ". The goals are open again.", in: ".claude/factory/src/readback/freeze.ts" },
  { text: "NOT FROZEN ", in: ".claude/factory/src/readback/freeze.ts" },
  { text: "Answer: ", in: ".claude/factory/src/evidence/words.ts" },
  { text: ", in the model.", in: ".claude/factory/src/evidence/words.ts" },
  { text: "EVIDENCE written for ", in: ".claude/factory/bin/evidence.ts" },
  { text: "EVIDENCE not written: ", in: ".claude/factory/bin/evidence.ts" },
  { text: "wrote ", in: ".claude/factory/bin/report.ts" },
  { text: "not clean: ", in: ".claude/factory/bin/report.ts" },
  { text: "REPORT clean", in: ".claude/factory/bin/report.ts" },
  { text: "REPORT not clean", in: ".claude/factory/bin/report.ts" },
  { text: "## Verdicts", in: ".claude/factory/src/report/section-verdicts.ts" },
  { text: "## Problems in the component's files", in: ".claude/factory/src/report/render-report.ts" },
  { text: "## Goals", in: ".claude/factory/src/report/section-goals.ts" },
  { text: "## Wrong versions", in: ".claude/factory/src/report/section-goals.ts" },
  { text: "## Trust list", in: ".claude/factory/src/report/section-trust.ts" },
  { text: "## Answers in the model", in: ".claude/factory/src/report/section-model.ts" },
  { text: "## What holds up each answer", in: ".claude/factory/src/report/section-model.ts" },
  { text: "## What was not checked", in: ".claude/factory/src/report/section-not-checked.ts" },
  { text: "## Production's step, as observed", in: ".claude/factory/src/report/section-production.ts" },
  { text: "Holds up nothing: a finding for the person.", in: ".claude/factory/src/report/section-model.ts" },
  { text: "CONTRACTS pass (", in: ".claude/factory/bin/connect.ts" },
  { text: "CONTRACTS fail (", in: ".claude/factory/bin/connect.ts" },
  { text: "CLAIMS pass (", in: ".claude/factory/bin/check-claims.ts" },
  { text: "CLAIMS fail (", in: ".claude/factory/bin/check-claims.ts" },
  { text: "TESTS ", in: ".claude/factory/bin/run-tests.ts" },
  { text: "ROWS generated for ", in: ".claude/factory/src/rows/commands.ts" },
  { text: "ROWS clear: ", in: ".claude/factory/src/rows/check.ts" },
  { text: "ROWS blocked (", in: ".claude/factory/src/rows/check.ts" },
  { text: "ASK ", in: ".claude/factory/src/rows/commands.ts" },
  { text: "PROBE ", in: ".claude/factory/src/rows/probe.ts" },
];
