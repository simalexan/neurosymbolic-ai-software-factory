// The six subcommands of bin/read-back.ts, each as a function from a located component to what
// is printed and the exit code. Exit 0: done, or nothing blocks. Exit 1: refused, or something
// blocks; every such line ends with who acts next. Exit 2: the command could not run.
import { join } from "node:path";
import { readManifest } from "../component/manifest.ts";
import { splitAnswer } from "./answer.ts";
import { printed, couldNotRun, type Outcome } from "./args.ts";
import { renderLine } from "./blockers.ts";
import { buildBundle, bundleFolder, bundleSpecOf, BUNDLE_README, BUNDLE_SPEC, clearBundle, readBundleSpec, writeBundle } from "./bundle.ts";
import { withFinding, withFindingMark, withReading, withResolution, type Changed } from "./changes.ts";
import { next, RUN_READ_BACK_AGAIN, withNext, type Next } from "./direction.ts";
import { hasFreezeRecords } from "./freeze.ts";
import { LOCK_MESSAGE, withLock } from "./lock.ts";
import { emptyReadBack, parseReadBack, readReadBack, READBACK_FILE, renderReadBack, type Choice, type Comparison, type FindingMark, type ReadBack } from "./record-file.ts";
import { whySameIsRefused } from "./reading-check.ts";
import { readingFile, readingsFolder, writeReadings } from "./readings.ts";
import { readSnapshot } from "./snapshot.ts";
import { readBackStatus } from "./status.ts";
import { MAX_FINDING_CHARS, MAX_READING_CHARS, nameProblem, readTextForRecord, textProblem } from "./text.ts";
import { writeRecordFile } from "./write-record.ts";

const TOOL = "read-back";
/** A Spec.lean full of the person's words would print one refusal per sentence; the first few say what to do. */
const MAX_BUNDLE_REFUSALS = 12;

export type Context = {
  readonly dir: string;
  readonly component: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** How long a writing command waits for another one to finish. Left out everywhere but in tests. */
  readonly lockWaitMs?: number;
};

function refusal(command: string, fact: string, direction: Next): Outcome {
  return printed(1, [`REFUSED ${withNext(`${command} ${fact}`, direction)}`]);
}

function more(problems: readonly string[]): string {
  const first = problems[0] ?? "";
  return problems.length > 1 ? `${first} (and ${problems.length - 1} more)` : first;
}

const REPAIR_MANIFEST = next("writer", "repairs factory.json (check-spec lists every problem)");
const RESTORE_GOAL_FILES = next("writer", "restores Spec.lean, goals.md and world.md to their form (check-spec lists every problem); a sentence itself changes only on the person's word");
const DECIDE_ABOUT_RECORD = next("person", `decides whether ${READBACK_FILE} is restored from version control or deleted; after a deletion the read-back starts again`);

function frozenRefusal(command: string, ctx: Context): Outcome {
  return refusal(command, `the goals of ${ctx.component} are frozen, and a reading of a frozen goal is closed`, next("person", `thaws the component first if a goal is to change: node .claude/factory/bin/freeze.ts ${ctx.component} --thaw --approved-by <name>`));
}

/** Writes `record` after checking that the strict reader will accept what is written. */
function save(ctx: Context, record: ReadBack, done: string): Outcome {
  const text = renderReadBack(record);
  const check = parseReadBack(text, ctx.component);
  if (!check.ok) return couldNotRun(TOOL, `the record would not be readable, so nothing was written: ${more(check.problems)}`);
  const problem = writeRecordFile(ctx.dir, READBACK_FILE, text);
  return problem === null ? printed(0, [done]) : couldNotRun(TOOL, problem);
}

/** Runs a command that reads, changes and writes the record, with no other such command in between. */
function alone(ctx: Context, command: () => Outcome): Outcome {
  const locked = withLock(ctx.dir, command, ctx.lockWaitMs);
  return locked.held ? locked.value : couldNotRun(TOOL, LOCK_MESSAGE);
}

function applied(ctx: Context, command: string, change: Changed, done: string): Outcome {
  return change.ok ? save(ctx, change.record, done) : refusal(command, change.problem, change.next);
}

/** `bundle`: writes the reader bundle, or refuses and leaves no older bundle behind. */
export function bundleCommand(ctx: Context): Outcome {
  const folder = bundleFolder(ctx.component, ctx.env);
  const bundle = buildBundle(ctx.dir, ctx.component);
  if (!bundle.ok) {
    const lines = bundle.refusals.slice(0, MAX_BUNDLE_REFUSALS).map((entry) => `REFUSED ${withNext(`bundle ${entry.fact}`, entry.next)}`);
    if (bundle.refusals.length > MAX_BUNDLE_REFUSALS) lines.push(`(${bundle.refusals.length - MAX_BUNDLE_REFUSALS} more refusals of the same kinds are not printed)`);
    // A refused bundle must not leave the bundle of an earlier Spec.lean for a reader to find.
    let cleared: string | null;
    try {
      cleared = clearBundle(folder);
    } catch {
      cleared = "an older bundle could not be removed";
    }
    if (cleared !== null) lines.push(`REFUSED ${withNext(`bundle ${cleared}`, next("main session", "removes that folder by hand before any reader is started"))}`);
    lines.push(`NO BUNDLE ${ctx.component}: the reader is given nothing`);
    return printed(1, lines);
  }
  const problem = writeBundle(folder, bundle);
  if (problem !== null) return couldNotRun(TOOL, problem);
  return printed(0, [
    `ok bundle ${join(folder, BUNDLE_SPEC)} (Spec.lean without its comments)`,
    `ok readme ${join(folder, BUNDLE_README)}`,
    `BUNDLE ${ctx.component}: ${bundle.goals} ${bundle.goals === 1 ? "goal" : "goals"} to read back. Start a reader that has seen nothing, with the one line: Bundle: ${join(folder, BUNDLE_SPEC)}`,
  ]);
}

export type RecordRequest = { readonly goal: number; readonly readingPath: string; readonly comparison: Comparison; readonly by: string };

/** `record`: stores the reader's reading of one goal and how it compares with the person's sentence. */
export function recordCommand(ctx: Context, request: RecordRequest): Outcome {
  return alone(ctx, () => record(ctx, request));
}

function record(ctx: Context, request: RecordRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("record", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);

  const manifest = readManifest(ctx.dir);
  if (!manifest.ok) return refusal("record", more(manifest.problems), REPAIR_MANIFEST);
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  if (!goalIds.includes(request.goal)) return refusal("record", `factory.json lists goals 1 to ${goalIds.length} and no goal ${request.goal}`, next("main session", "records the reading under the number of a listed goal"));

  const snapshot = readSnapshot(ctx.dir);
  if (!snapshot.ok) return refusal("record", more(snapshot.problems), RESTORE_GOAL_FILES);
  const sentence = snapshot.value.sentences.get(request.goal);
  if (sentence === undefined) return refusal("record", `goals.md has no goal ${request.goal} to compare the reading with`, next("writer", "makes factory.json and Spec.lean list exactly the goals of goals.md"));

  // The reading is of the bundle. If the bundle is not what the Spec.lean of this moment gives,
  // the reader read another Lean, and recording its words against this one would be false.
  const bundle = readBundleSpec(bundleFolder(ctx.component, ctx.env));
  if (bundle === null) return refusal("record", `there is no reader bundle for ${ctx.component}, so nothing shows which Lean this reading is of`, next("main session", RUN_READ_BACK_AGAIN));
  if (bundle !== bundleSpecOf(snapshot.value.specText)) {
    return refusal("record", "the Lean of Spec.lean changed after the reader bundle was written, so this reading is of another Lean", next("main session", RUN_READ_BACK_AGAIN));
  }

  const reading = readTextForRecord(request.readingPath, "the reading file", MAX_READING_CHARS);
  if (reading.kind === "unreadable") return couldNotRun(TOOL, reading.problem);
  if (reading.kind === "refused") return refusal("record", reading.problem, next("main session", "saves the reader's answer for this goal as plain text and records it again"));
  // The reader heads each block `Goal <N>`. A block filed under another goal's number is a mix-up, not a reading of that goal.
  const headed = /^Goal ([0-9]+)$/.exec(reading.text.split("\n")[0] ?? "");
  if (headed !== null && Number(headed[1]) !== request.goal) {
    return refusal("record", `the reading file starts with "Goal ${headed[1]}" and was given as the reading of goal ${request.goal}`, next("main session", "records each block of the reader's answer under its own goal"));
  }
  // A reading that could not read the goal, suspects it is empty, or could not see a name the goal uses has not shown that the Lean says the sentence.
  const notSame = request.comparison === "same" ? whySameIsRefused(reading.text, snapshot.value.specText, request.goal) : null;
  if (notSame !== null) return refusal("record", `${notSame.fact}, so it is not recorded as same`, next("main session", notSame.what));

  const existing = readReadBack(ctx.dir);
  if (!existing.ok) return refusal("record", more(existing.problems), DECIDE_ABOUT_RECORD);
  const record = withReading(
    existing.value ?? emptyReadBack(ctx.component),
    { goal: request.goal, sentence, reading: reading.text, comparison: request.comparison, comparedBy: request.by, against: snapshot.value.against, resolution: null },
    goalIds,
  );
  return save(ctx, record, `ok record goal ${request.goal}: ${request.comparison} (compared by ${request.by})`);
}

/**
 * `save`: splits the reader's whole answer into one reading file per goal, under
 * `<transient>/readings/<component>/`, and prints the `record` line for each. It records nothing:
 * comparing a reading with its sentence is the main session's judgement, with the person. The
 * printed lines name the workspace's own components, without `--components-dir`.
 */
export function saveCommand(ctx: Context, answerPath: string): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("save", ctx);
  const manifest = readManifest(ctx.dir);
  if (!manifest.ok) return refusal("save", more(manifest.problems), REPAIR_MANIFEST);
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  const snapshot = readSnapshot(ctx.dir);
  if (!snapshot.ok) return refusal("save", more(snapshot.problems), RESTORE_GOAL_FILES);

  const answer = readTextForRecord(answerPath, "the answer file", MAX_READING_CHARS * (goalIds.length + 1));
  if (answer.kind === "unreadable") return couldNotRun(TOOL, answer.problem);
  const again = next("main session", "saves the reader's whole answer as plain text, from its line \"Goal 1\" to its closing \"Gaps:\" line, and runs save again; a reader that left something out is replaced by a fresh reader on the bundle");
  if (answer.kind === "refused") return refusal("save", answer.problem, again);
  const split = splitAnswer(answer.text, goalIds);
  if (!split.ok) return refusal("save", `the answer file ${split.problem}`, again);
  for (const reading of split.readings) {
    const problem = textProblem(reading.text, MAX_READING_CHARS);
    if (problem !== null) return refusal("save", `the reading of goal ${reading.goal} ${problem}`, again);
  }

  const folder = readingsFolder(ctx.component, ctx.env);
  const problem = writeReadings(folder, split.readings);
  if (problem !== null) return couldNotRun(TOOL, problem);
  const lines: string[] = [];
  for (const reading of split.readings) {
    const notSame = whySameIsRefused(reading.text, snapshot.value.specText, reading.goal);
    lines.push(`ok save goal ${reading.goal}: ${join(folder, readingFile(reading.goal))}${notSame === null ? "" : `; same is refused for it: ${notSame.fact}`}`);
  }
  const saved = `SAVED ${ctx.component}: ${split.readings.length} ${split.readings.length === 1 ? "reading" : "readings"}, nothing recorded`;
  lines.push(withNext(saved, next("main session", "compares each reading with the sentence of its goal in goals.md and runs the line below for it, with --comparison same, narrower, different or empty")));
  for (const reading of split.readings) {
    lines.push(`node .claude/factory/bin/read-back.ts record ${ctx.component} --goal ${reading.goal} --reading ${join(folder, readingFile(reading.goal))} --comparison <comparison>`);
  }
  return printed(0, lines);
}

export type ResolveGoalRequest = { readonly goal: number; readonly choice: Choice; readonly by: string };

/** `resolve --goal`: stores what the person picked for a reading that is not `same`. */
export function resolveGoalCommand(ctx: Context, request: ResolveGoalRequest): Outcome {
  return alone(ctx, () => resolveGoal(ctx, request));
}

function resolveGoal(ctx: Context, request: ResolveGoalRequest): Outcome {
  if (hasFreezeRecords(ctx.dir)) return frozenRefusal("resolve", ctx);
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const snapshot = readSnapshot(ctx.dir);
  if (!snapshot.ok) return refusal("resolve", more(snapshot.problems), RESTORE_GOAL_FILES);
  const existing = readReadBack(ctx.dir);
  if (!existing.ok) return refusal("resolve", more(existing.problems), DECIDE_ABOUT_RECORD);
  const change = withResolution(existing.value ?? emptyReadBack(ctx.component), request.goal, { choice: request.choice, by: request.by }, snapshot.value.against, snapshot.value.sentences.get(request.goal));
  return applied(ctx, "resolve", change, `ok resolve goal ${request.goal}: ${request.choice} by ${request.by}`);
}

export type ResolveFindingRequest = { readonly id: number; readonly mark: FindingMark; readonly by: string };

/** `resolve --finding`: stores that the person marked a breaker finding handled or accepted. */
export function resolveFindingCommand(ctx: Context, request: ResolveFindingRequest): Outcome {
  return alone(ctx, () => resolveFinding(ctx, request));
}

function resolveFinding(ctx: Context, request: ResolveFindingRequest): Outcome {
  const byProblem = nameProblem(request.by);
  if (byProblem !== null) return couldNotRun(TOOL, `the name given to --by ${byProblem}`);
  const existing = readReadBack(ctx.dir);
  if (!existing.ok) return refusal("resolve", more(existing.problems), DECIDE_ABOUT_RECORD);
  const change = withFindingMark(existing.value ?? emptyReadBack(ctx.component), request.id, request.mark, request.by);
  return applied(ctx, "resolve", change, `ok resolve finding ${request.id}: ${request.mark} by ${request.by}`);
}

export type BreakerRequest = { readonly findingPath: string; readonly goal: number | null };

/** `breaker`: stores one finding of the breaker. It stays open until the person marks it. */
export function breakerCommand(ctx: Context, request: BreakerRequest): Outcome {
  return alone(ctx, () => breaker(ctx, request));
}

function breaker(ctx: Context, request: BreakerRequest): Outcome {
  if (request.goal !== null) {
    const manifest = readManifest(ctx.dir);
    if (!manifest.ok) return refusal("breaker", more(manifest.problems), REPAIR_MANIFEST);
    if (!manifest.value.goals.some((goal) => goal.id === request.goal)) {
      return refusal("breaker", `factory.json lists goals 1 to ${manifest.value.goals.length} and no goal ${request.goal}`, next("main session", "names a listed goal, or leaves --goal out for a finding about all of them"));
    }
  }
  const snapshot = readSnapshot(ctx.dir);
  if (!snapshot.ok) return refusal("breaker", more(snapshot.problems), RESTORE_GOAL_FILES);
  const finding = readTextForRecord(request.findingPath, "the finding file", MAX_FINDING_CHARS);
  if (finding.kind === "unreadable") return couldNotRun(TOOL, finding.problem);
  if (finding.kind === "refused") return refusal("breaker", finding.problem, next("main session", "saves the finding as plain text and records it again"));
  const existing = readReadBack(ctx.dir);
  if (!existing.ok) return refusal("breaker", more(existing.problems), DECIDE_ABOUT_RECORD);
  const before = existing.value ?? emptyReadBack(ctx.component);
  const change = withFinding(before, finding.text, request.goal, snapshot.value.against);
  return applied(ctx, "breaker", change, `ok breaker finding ${before.findings.length + 1} recorded; it is open until the person marks it handled or accepted`);
}

function indented(label: string, text: string): string[] {
  return [`    ${label}:`, ...text.split("\n").map((line) => `      ${line}`)];
}

/** `status`: one line per goal and per finding, then whether anything blocks approval. */
export function statusCommand(ctx: Context, showReadings: boolean): Outcome {
  const status = readBackStatus(ctx.dir);
  const lines: string[] = [];
  for (const line of status.lines) {
    lines.push(renderLine(line));
    if (!showReadings || status.record === null) continue;
    const goal = /^goal ([0-9]+)$/.exec(line.id);
    const finding = /^finding ([0-9]+)$/.exec(line.id);
    if (goal !== null) {
      const number = Number(goal[1]);
      const sentence = status.snapshot?.sentences.get(number);
      const entry = status.record.goals.find((candidate) => candidate.goal === number);
      if (sentence !== undefined) lines.push(...indented("sentence", sentence));
      if (entry !== undefined && entry.sentence !== sentence) lines.push(...indented("compared with the earlier sentence", entry.sentence));
      if (entry !== undefined) lines.push(...indented("reading", entry.reading));
    } else if (finding !== null) {
      const entry = status.record.findings.find((candidate) => candidate.id === Number(finding[1]));
      if (entry !== undefined) lines.push(...indented("finding", entry.finding));
    }
  }
  lines.push(...status.notes);
  lines.push(status.blocked === 0 ? "READ-BACK clear: nothing blocks approval" : `READ-BACK blocked (${status.blocked})`);
  return printed(status.blocked === 0 ? 0 : 1, lines);
}
