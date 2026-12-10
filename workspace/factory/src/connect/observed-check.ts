// The `observed` check: Observed.lean is, byte for byte, what the generator gives for
// connect/observed.json and the implementation type of the frozen factory.json; and the
// abstraction the harness ran is the one the person approved.
//
// CLAIM when it passes: the handler Lean compiles as `Observed.handler` is the table of
// connect/observed.json, as far as parseObserved and renderObservedLean are right (they are what is
// trusted here), and production.alpha is the approved hash.
//
// WHAT IT DOES NOT SHOW: that the table is what production does. That is the CI re-run's (the
// harness at the recorded commit, or on the working tree when no commit was recorded, writes these
// bytes), and beyond it the harness's and α's. The gate never runs production. A component without
// observed.json fails it: the connect gate is for a component whose production step was observed.
import { OBSERVED_JSON, parseObserved, throwingRows, type ObservedFile } from "./observed-format.ts";
import { OBSERVED_LEAN, ObservedNotTotal, renderObservedLean } from "./observed-lean.ts";

export const ALPHA_APPROVAL = "connect/alpha.sha256";

export type ObservedCheck = { ok: boolean; detail: string; problems: string[]; observed: ObservedFile | null };

const REGENERATE = "run connect.ts observed for this component";

function decode(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

function firstDifferentLine(a: string, b: string): number {
  const left = a.split("\n");
  const right = b.split("\n");
  let line = 0;
  while (line < left.length && line < right.length && left[line] === right[line]) line += 1;
  return line + 1;
}

function failed(problems: string[], observed: ObservedFile | null): ObservedCheck {
  const first = problems[0] ?? "";
  return { ok: false, detail: problems.length === 1 ? first : `${problems.length} problems; first: ${first}`, problems, observed };
}

/**
 * The approved hash of the abstraction: connect/alpha.sha256 holds one line, 64 lowercase hex
 * digits, two spaces, and the adapter's path in production. It is a written file that the person
 * freezes with factory.json's `frozen` list, so a changed abstraction goes back to the person.
 */
export function readAlphaApproval(bytes: Uint8Array | null): { sha256: string; path: string } | string {
  if (bytes === null) return `${ALPHA_APPROVAL} is missing: nobody approved an abstraction`;
  const text = decode(bytes);
  const match = text === null ? null : /^([0-9a-f]{64}) {2}([A-Za-z0-9._/-]{1,200})\n$/.exec(text);
  if (match === null) return `${ALPHA_APPROVAL} is not one line "<sha256>  <path of the adapter>"`;
  return { sha256: match[1] ?? "", path: match[2] ?? "" };
}

/**
 * The check on the bytes of the three files; null stands for a file that does not exist. Pure.
 * `implementationType` is factory.json's, or null when the manifest could not be read.
 */
export function checkObservedBytes(observedJson: Uint8Array | null, observedLean: Uint8Array | null, alphaApproval: Uint8Array | null, implementationType: string | null): ObservedCheck {
  if (observedJson === null) {
    if (observedLean === null) return failed([`no observed step (neither ${OBSERVED_JSON} nor ${OBSERVED_LEAN} exists): run the production harness`], null);
    return failed([`${OBSERVED_LEAN} exists but ${OBSERVED_JSON} does not: a generated file without its source`], null);
  }
  const text = decode(observedJson);
  if (text === null) return failed([`${OBSERVED_JSON} is not valid UTF-8`], null);
  const parsed = parseObserved(text);
  if (!parsed.ok) return failed(parsed.problems, null);
  const observed = parsed.value;
  const problems: string[] = [];
  const approval = readAlphaApproval(alphaApproval);
  if (typeof approval === "string") problems.push(approval);
  else if (approval.sha256 !== observed.production.alpha) problems.push(`the harness ran an abstraction with SHA-256 ${observed.production.alpha}, and ${ALPHA_APPROVAL} approves ${approval.sha256}: a changed abstraction goes back to the person`);
  const thrown = throwingRows(observed);
  if (thrown.length > 0) {
    const first = thrown[0];
    problems.push(`production's step threw on ${thrown.length} of ${observed.rows.length} rows (first: state ${first?.state} with call ${first?.call}, ${first?.throws}): a partial step gives no total handler, a finding about production`);
    return failed(problems, observed);
  }
  if (implementationType === null) return failed([...problems, `${OBSERVED_LEAN} cannot be generated: factory.json could not be read`], observed);
  if (observedLean === null) return failed([...problems, `${OBSERVED_LEAN} is missing: ${REGENERATE}`], observed);
  let expected: string;
  try {
    expected = renderObservedLean(observed, implementationType);
  } catch (error) {
    if (error instanceof ObservedNotTotal || error instanceof TypeError) return failed([...problems, error.message], observed);
    throw error;
  }
  if (!Buffer.from(expected, "utf8").equals(observedLean)) {
    const found = decode(observedLean);
    const where = found === null ? "it is not valid UTF-8" : `first difference at line ${firstDifferentLine(expected, found)}`;
    problems.push(`${OBSERVED_LEAN} is not the text ${OBSERVED_JSON} generates (${where}): ${REGENERATE}`);
  }
  if (problems.length > 0) return failed(problems, observed);
  return {
    ok: true,
    detail: `${OBSERVED_LEAN} is the text ${OBSERVED_JSON} generates (${observed.states.length} abstract states, ${observed.calls.length} calls, ${observed.rows.length} rows, ${observed.production.commit === null ? "no production commit recorded" : `production commit ${observed.production.commit}`}); the abstraction is the approved one`,
    problems: [],
    observed,
  };
}
