// Shared by the read-back and freeze tests: a temporary workspace with a components folder and a
// transient folder, and a small component (a bell and a button) that every check accepts.
// The component's text is written here, not copied from another part's fixtures, so these tests
// fail only when this part changes.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { run as runFreezeBin } from "../../bin/freeze.ts";
import { run as runReadBackBin } from "../../bin/read-back.ts";
import { run as runRowsBin } from "../../bin/rows.ts";
import { hasFreezeRecords } from "../../src/readback/freeze.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { writeLakefile } from "../../src/component/lakefile.ts";
import type { Outcome } from "../../src/readback/args.ts";
import { NEXT_PATTERN } from "../../src/readback/direction.ts";

export const GOAL_1 = "The bell rings at most once, however many times the press arrives.";
export const GOAL_2 = "The bell never rings if the button was never pressed.";
export const PROMISE_1 = "the wire delivers calls in any order and any number of times.";
export const PROMISE_2 = "a press arrives only if the button was really pressed.";

export const GOALS_MD = `1. ${GOAL_1}\n2. ${GOAL_2}\n`;
export const WORLD_MD = `- ${PROMISE_1}\n- ${PROMISE_2}\n`;

export const SPEC_LEAN = [
  "/-!",
  "Spec: what must be true of any implementation.",
  "-/",
  "set_option autoImplicit false",
  "",
  "namespace Spec",
  "",
  "/-- What can arrive on the wire in one call. -/",
  "inductive Call where",
  "  | press",
  "  | noise",
  "  deriving DecidableEq, Repr",
  "",
  "/-- Any implementation: a memory, its value at the start, and what one call does. -/",
  "structure Handler where",
  "  State : Type",
  "  init : State",
  "  step : State → Call → State × Bool",
  "",
  "/-- How often the bell rings when `calls` arrive one after another, starting from memory `s`. -/",
  "def Handler.ringsFrom (h : Handler) (s : h.State) : List Call → Nat",
  "  | [] => 0",
  "  | c :: cs => (if (h.step s c).2 = true then 1 else 0) + h.ringsFrom (h.step s c).1 cs -- one call at a time",
  "",
  "/-- One history of the outside world. -/",
  "structure World where",
  `  /-- Assumption: ${PROMISE_1} -/`,
  "  calls : List Call",
  "  /-- Whether the button was really pressed. -/",
  "  pressed : Bool",
  `  /-- Assumption: ${PROMISE_2} -/`,
  "  genuine : Call.press ∈ calls → pressed = true",
  "",
  `/-- Goal 1: ${GOAL_1} -/`,
  "def Goal1 (h : Handler) : Prop :=",
  "  ∀ w : World, h.ringsFrom h.init w.calls ≤ 1",
  "",
  `/-- Goal 2: ${GOAL_2} -/`,
  "def Goal2 (h : Handler) : Prop :=",
  "  ∀ w : World, w.pressed = false → h.ringsFrom h.init w.calls = 0",
  "",
  "/-- Every feature goal. -/",
  "def Goals (h : Handler) : Prop :=",
  "  Goal1 h ∧ Goal2 h",
  "",
  "end Spec",
  "",
].join("\n");

export function manifestJson(component: string): string {
  return `${JSON.stringify(
    {
      factory: 1,
      component,
      implementationType: "Spec.Handler",
      implementation: "Impl.handler",
      goals: [
        { id: 1, statement: "Spec.Goal1", theorem: "Verdict.goal1" },
        { id: 2, statement: "Spec.Goal2", theorem: "Verdict.goal2" },
      ],
      top: { statement: "Spec.Goals", theorem: "Verdict.goals_hold" },
      bridge: null,
      frozen: ["Spec.lean", "factory.json", "goals.md", "world.md"],
      requireWrongVersionPerGoal: true,
    },
    null,
    2,
  )}\n`;
}

export type Workspace = {
  /** The folder that holds the component folders. */
  readonly components: string;
  /** What FACTORY_TRANSIENT_DIR is set to for the tools under test. */
  readonly transient: string;
  /** A place for reading and finding files, outside the component and outside the bundle. */
  readonly scratch: string;
};

/** Runs `body` with a fresh workspace and removes it afterwards, also when the body throws. */
export function withWorkspace<T>(body: (workspace: Workspace) => T): T {
  // realpath: on a Mac the temp folder sits behind a link, and some of these tests are about links.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-readback-")));
  const workspace: Workspace = { components: join(root, "components"), transient: join(root, "transient"), scratch: join(root, "scratch") };
  mkdirSync(workspace.components);
  mkdirSync(workspace.scratch);
  try {
    return body(workspace);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** The same for a body that waits for child processes. */
export async function withWorkspaceAsync<T>(body: (workspace: Workspace) => Promise<T>): Promise<T> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-readback-")));
  const workspace: Workspace = { components: join(root, "components"), transient: join(root, "transient"), scratch: join(root, "scratch") };
  mkdirSync(workspace.components);
  mkdirSync(workspace.scratch);
  try {
    return await body(workspace);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function write(dir: string, path: string, content: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

export function read(dir: string, path: string): string {
  return readFileSync(join(dir, path), "utf8");
}

/** Replaces `from` (which must occur) by `to` in one file of `dir`. */
export function edit(dir: string, path: string, from: string, to: string): void {
  const text = read(dir, path);
  if (!text.includes(from)) throw new Error(`edit: ${path} does not hold ${JSON.stringify(from)}`);
  write(dir, path, text.replace(from, to));
}

/** Writes the generated lakefile.toml for what the folder holds now. */
export function writeGeneratedLakefile(dir: string, component: string): void {
  const written = writeLakefile(dir, component, listComponentFiles(dir, { frozen: [] }).files);
  if (!written.ok) throw new Error(`lakefile: ${written.detail}`);
}

/** A component every check accepts, before any read-back. Returns its folder. */
export function makeBell(workspace: Workspace, component = "bell"): string {
  const dir = join(workspace.components, component);
  mkdirSync(dir);
  write(dir, "goals.md", GOALS_MD);
  write(dir, "world.md", WORLD_MD);
  write(dir, "Spec.lean", SPEC_LEAN);
  write(dir, "factory.json", manifestJson(component));
  writeGeneratedLakefile(dir, component);
  return dir;
}

export function readBack(workspace: Workspace, ...args: string[]): Outcome {
  return runReadBackBin([...args, "--components-dir", workspace.components], { FACTORY_TRANSIENT_DIR: workspace.transient });
}

export function freeze(workspace: Workspace, ...args: string[]): Outcome {
  return runFreezeBin([...args, "--components-dir", workspace.components]);
}

export function rows(workspace: Workspace, ...args: string[]): Outcome {
  return runRowsBin([...args, "--components-dir", workspace.components]);
}

/**
 * Has the person approve every goal of the fixture without rows: its Spec has no Check.lean, so no
 * goal can be cleared through rows, and the freeze then has Lean decide nothing. The fast tests
 * run no Lean; the rows themselves are tested in tests/rows/ and tests/lean/rows/.
 */
export function withoutRows(workspace: Workspace, component = "bell", goals: readonly number[] = [1, 2], by = "the person"): void {
  if (hasFreezeRecords(join(workspace.components, component))) return;
  for (const goal of goals) {
    // A component the tools refuse (a broken factory.json, a missing folder) is the freeze's to refuse: the tests about that read its lines.
    const outcome = rows(workspace, "resolve", component, "--goal", String(goal), "--choice", "without-rows", "--by", by);
    if (outcome.code === 2 && !outcome.stderr.includes("no such component")) throw new Error(`rows resolve goal ${goal}: ${outcome.stdout}${outcome.stderr}`);
  }
}

/** Saves `text` as a reading or finding file and returns its path. */
export function scratchFile(workspace: Workspace, name: string, text: string): string {
  const path = join(workspace.scratch, name);
  writeFileSync(path, text);
  return path;
}

export function reading(goal: number): string {
  return `Goal ${goal}\nGuarantees: whatever calls arrive, the stated property of goal ${goal} holds.\nDoes not say: that the bell ever rings.\nEmpty: no — an implementation that rings twice fails it.\n`;
}

/** Bundle, then one reading per goal recorded with the given comparisons (default: both `same`). */
export function readBackAll(workspace: Workspace, component = "bell", comparisons: readonly string[] = ["same", "same"]): void {
  const bundle = readBack(workspace, "bundle", component);
  if (bundle.code !== 0) throw new Error(`bundle: ${bundle.stdout}${bundle.stderr}`);
  comparisons.forEach((comparison, index) => {
    const goal = index + 1;
    const file = scratchFile(workspace, `goal-${goal}.txt`, reading(goal));
    const recorded = readBack(workspace, "record", component, "--goal", String(goal), "--reading", file, "--comparison", comparison);
    if (recorded.code !== 0) throw new Error(`record goal ${goal}: ${recorded.stdout}${recorded.stderr}`);
  });
}

/** The lines of an outcome that refuse or block. */
export function refusals(outcome: Outcome): string[] {
  return outcome.stdout.split("\n").filter((line) => line.startsWith("REFUSED ") || line.startsWith("BLOCKED "));
}

/** Fails unless the outcome refuses at least once and every refusal says who acts next: the writer, the main session or the person. */
export function assertEveryRefusalNamesWhoIsNext(outcome: Outcome): void {
  const lines = refusals(outcome);
  if (lines.length === 0) throw new Error(`no refusal in: ${outcome.stdout}${outcome.stderr}`);
  for (const line of lines) {
    if (!NEXT_PATTERN.test(line)) throw new Error(`a refusal does not say who acts next: ${line}`);
  }
}

/** No printed line may name the temporary component folder: tool output holds no absolute path of a component. */
export function assertNoComponentPath(outcome: Outcome, workspace: Workspace): void {
  if (`${outcome.stdout}${outcome.stderr}`.includes(workspace.components)) throw new Error(`output names the components folder: ${outcome.stdout}${outcome.stderr}`);
}

/** `freeze.ts <component> --approved-by "the person"`, checked for absolute paths of the component. */
export function approve(workspace: Workspace, component = "bell"): Outcome {
  withoutRows(workspace, component);
  const outcome = freeze(workspace, component, "--approved-by", "the person");
  assertNoComponentPath(outcome, workspace);
  return outcome;
}

/** A refused freeze: exit 1, exactly the expected refusals in order, each naming who is next, and nothing written. */
export function assertFreezeRefused(outcome: Outcome, dir: string, expected: readonly RegExp[]): void {
  if (outcome.code !== 1) throw new Error(`expected a refusal (exit 1), found exit ${outcome.code}: ${outcome.stdout}${outcome.stderr}`);
  assertEveryRefusalNamesWhoIsNext(outcome);
  const lines = refusals(outcome);
  if (lines.length !== expected.length) throw new Error(`expected ${expected.length} refusals, found ${lines.length}:\n${lines.join("\n")}`);
  expected.forEach((pattern, index) => {
    if (!pattern.test(lines[index] ?? "")) throw new Error(`refusal ${index + 1} is not ${String(pattern)}: ${lines[index] ?? ""}`);
  });
  const summary = `NOT FROZEN ${basename(dir)} (${expected.length} ${expected.length === 1 ? "refusal" : "refusals"})`;
  if (!outcome.stdout.split("\n").includes(summary)) throw new Error(`no line "${summary}" in: ${outcome.stdout}`);
  // Nothing is written on a refusal, not even a draft.
  const left = readdirSync(dir).filter((name) => name === "frozen.sha256" || name === "approval.json" || name.startsWith("."));
  if (left.length > 0) throw new Error(`a refused freeze left files behind: ${left.join(", ")}`);
}
