// What the report may take from the CI re-run of the production harness: the lines
// `observe.ts <component> --check` printed, which `make report` ran itself into a folder of its
// own and names with --rerun. Like a verdict file, the report cannot tell where the lines came
// from; unlike one, they are held to the component's own connect/observed.json: a pass counts only
// when its `ok observed-rerun` line names exactly the commit, or the absence of one, that the file
// records.
import { readTextFile } from "../component/read-text.ts";
import { atCommit, OBSERVED_JSON, type ObservedFile } from "../connect/observed-format.ts";

export const RERUN_PASS = "OBSERVED-RERUN pass";
export const RERUN_FAIL = "OBSERVED-RERUN fail";

/** The line a re-run that passed prints for this file, word for word. */
export function rerunPassLine(file: ObservedFile): string {
  return `ok observed-rerun the harness ${atCommit(file.production.commit)} writes ${OBSERVED_JSON} byte for byte`;
}

export type RerunRead =
  | { kind: "not-given" }
  | { kind: "missing" }
  | { kind: "unusable"; problem: string }
  | { kind: "pass"; line: string; notes: string[] }
  | { kind: "fail"; failures: string[] };

const MAX_LINES = 200;

/**
 * Reads the re-run's lines at `path`. `observed` is the component's observed file, or null when
 * it has none or it cannot be read: then no pass is taken, whatever the lines say.
 */
export function readRerunFile(path: string | undefined, observed: ObservedFile | null): RerunRead {
  if (path === undefined) return { kind: "not-given" };
  const file = readTextFile(path, "observed re-run");
  if (file.kind === "absent") return { kind: "missing" };
  if (file.kind === "problem") return { kind: "unusable", problem: file.problem };
  const lines = file.text.split("\n").filter((line) => line !== "");
  if (lines.length > MAX_LINES) return { kind: "unusable", problem: `the re-run printed ${lines.length} lines, more than ${MAX_LINES}` };
  const last = lines.at(-1);
  if (last === RERUN_FAIL) {
    const failures = lines.filter((line) => line.startsWith("FAIL "));
    return { kind: "fail", failures: failures.length > 0 ? failures : ["the re-run failed and printed no FAIL line"] };
  }
  if (last !== RERUN_PASS) return { kind: "unusable", problem: `its last line is neither ${RERUN_PASS} nor ${RERUN_FAIL}` };
  if (observed === null) return { kind: "unusable", problem: `it says pass, and the component holds no ${OBSERVED_JSON} it could be about` };
  const expected = rerunPassLine(observed);
  if (!lines.includes(expected) || lines.some((line) => line.startsWith("FAIL "))) return { kind: "unusable", problem: `it says pass, and it does not hold the line a pass prints for this ${OBSERVED_JSON}, or it holds a FAIL line` };
  return { kind: "pass", line: expected, notes: lines.filter((line) => line.startsWith("note: ")) };
}
