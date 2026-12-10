// The three files a reading is made against, read once: their text, their SHA-256 and the goal
// sentences of goals.md. Every hash is taken from the bytes that were also parsed, so a file
// that changes between two reads cannot give a hash of one version and sentences of another.
import { join } from "node:path";
import { readTextFile } from "../component/read-text.ts";
import { fail, ok, type Result } from "../component/result.ts";
import { sha256OfBytes } from "../frozen/hash.ts";
import { parseSpec } from "../spec/parse-spec.ts";
import { SPEC_FILE } from "../spec/read-spec.ts";
import { GOALS_FILE, parseGoalsMd, WORLD_FILE } from "../spec/sentences.ts";

/** The SHA-256 of Spec.lean, goals.md and world.md, as lowercase hex. */
export type Against = { readonly spec: string; readonly goals: string; readonly world: string };

export type Snapshot = {
  readonly specText: string;
  readonly goalsText: string;
  readonly worldText: string;
  readonly against: Against;
  /** The sentence of each goal of goals.md, by goal number. */
  readonly sentences: ReadonlyMap<number, string>;
  /** The sentence of each "Goal N:" comment of Spec.lean, by goal number: what the freeze holds goals.md to. */
  readonly specSentences: ReadonlyMap<number, string>;
};

function hashOfText(text: string): string {
  // readTextFile accepts only valid UTF-8 without a byte-order mark, so encoding the text again gives the file's bytes.
  return sha256OfBytes(Buffer.from(text, "utf8"));
}

/**
 * The snapshot of the component in `dir`, or the problems that stopped it: a missing or
 * unreadable file, or a goals.md that does not follow its grammar (its sentences would be a guess).
 */
export function readSnapshot(dir: string): Result<Snapshot> {
  const problems: string[] = [];
  const read = (name: string): string | null => {
    const file = readTextFile(join(dir, name), name);
    if (file.kind === "text") return file.text;
    problems.push(file.kind === "absent" ? `${name} is missing` : file.problem);
    return null;
  };
  const specText = read(SPEC_FILE);
  const goalsText = read(GOALS_FILE);
  const worldText = read(WORLD_FILE);
  if (specText === null || goalsText === null || worldText === null) return fail(problems);

  const goals = parseGoalsMd(goalsText);
  if (goals.problems.length > 0) return fail(goals.problems.map((problem) => `${GOALS_FILE} ${problem}`));

  return ok({
    specText,
    goalsText,
    worldText,
    against: { spec: hashOfText(specText), goals: hashOfText(goalsText), world: hashOfText(worldText) },
    sentences: new Map(goals.goals.map((goal) => [goal.number, goal.sentence] as const)),
    // A goal line without a usable number is the grammar's problem (check-spec reports it); it has no comment to compare here.
    specSentences: new Map(parseSpec(specText).goals.flatMap((goal) => (goal.number === null ? [] : [[goal.number, goal.sentence] as const]))),
  });
}
