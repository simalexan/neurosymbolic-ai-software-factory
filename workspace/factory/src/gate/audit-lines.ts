// Reads what the auditor printed and decides whether it can be used at all.
// The auditor's lines are used only when the whole run fits its protocol: every line well formed,
// the ids exactly the ones the request calls for, and the exit code the one the lines imply.
// A short list, an extra line or a crash is a failed audit, never a partial pass. Pure.
import type { Check } from "../types.ts";
import type { AuditObligation, ExpectedLine, TypeExpression } from "./audit-request.ts";
import { count, oneLine } from "./detail.ts";

/** How the auditor process ended: an exit code, or a word for anything else (a signal, a timeout, no start). */
export type AuditExit = { readonly kind: "exited"; readonly status: number } | { readonly kind: "stopped"; readonly how: string };

export type AuditReading =
  /** The run fits the protocol. `lines` are the auditor's lines, in its order, some of which may have failed. */
  | { readonly usable: true; readonly lines: readonly Check[]; readonly summary: string }
  /** It does not. `lines` are shown only for an honest "could not run" (exit 2), where they say why. */
  | { readonly usable: false; readonly lines: readonly Check[]; readonly problem: string };

const KEYS = "id,ok,detail";

/** The check lines of the auditor's stdout, or the first reason it is not a list of check lines. */
export function parseAuditLines(stdout: string): { lines: Check[] } | { problem: string } {
  const lines: Check[] = [];
  const rows = stdout.split("\n");
  if (rows[rows.length - 1] === "") rows.pop();
  for (const [index, row] of rows.entries()) {
    const at = `line ${index + 1} of the auditor's output`;
    let value: unknown;
    try {
      value = JSON.parse(row);
    } catch {
      return { problem: `${at} is not JSON` };
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) return { problem: `${at} is not an object` };
    const record = value as Record<string, unknown>;
    const { id, ok, detail } = record;
    if (Object.keys(record).join(",") !== KEYS || typeof id !== "string" || typeof ok !== "boolean" || typeof detail !== "string") {
      return { problem: `${at} does not have exactly the keys id, ok, detail` };
    }
    lines.push({ id, ok, detail });
  }
  return { lines };
}

function show(id: string | undefined): string {
  return id === undefined ? "nothing" : oneLine(id, 120);
}

/** The first place where the ids received differ from the ids the request calls for, or null when they agree. */
export function idMismatch(expected: readonly ExpectedLine[], received: readonly Check[]): string | null {
  for (let i = 0; i < Math.max(expected.length, received.length); i += 1) {
    const want = expected[i];
    const got = received[i]?.id;
    if (want === undefined) return `the auditor printed ${count(received.length, "line")} where the request calls for ${expected.length}; the first extra one is ${show(got)}`;
    if (got === want.present || (want.absent !== null && got === want.absent)) continue;
    return `line ${i + 1} of the auditor's output is ${show(got)} where the request calls for ${want.present}`;
  }
  return null;
}

/**
 * Whether the auditor's run can be used, and its lines.
 *
 * Exit 0: every line the request calls for is there and ok. Exit 1: every line is there and at
 * least one is not ok. Exit 2: the audit could not run, and its lines are `request` failing, or
 * `request` ok then `load` failing. Anything else is a failed audit.
 */
export function readAudit(expected: readonly ExpectedLine[], exit: AuditExit, stdout: string): AuditReading {
  if (exit.kind === "stopped") return { usable: false, lines: [], problem: `the auditor ${exit.how}` };
  const parsed = parseAuditLines(stdout);
  if ("problem" in parsed) return { usable: false, lines: [], problem: `${parsed.problem} (exit ${exit.status})` };
  const { lines } = parsed;
  const failed = lines.filter((line) => !line.ok);

  if (exit.status === 2) {
    const ids = lines.map((line) => line.id).join(",");
    const last = lines[lines.length - 1];
    const honest = (ids === "request" || ids === "request,load") && failed.length === 1 && last !== undefined && !last.ok;
    if (!honest || last === undefined) return { usable: false, lines: [], problem: "the auditor exited 2 without saying on its request or load line why it could not run" };
    return { usable: false, lines, problem: `the auditor could not run: ${last.id}: ${oneLine(last.detail, 300)}` };
  }
  if (exit.status !== 0 && exit.status !== 1) return { usable: false, lines: [], problem: `the auditor stopped with exit code ${exit.status}` };

  const mismatch = idMismatch(expected, lines);
  if (mismatch !== null) return { usable: false, lines: [], problem: `${mismatch} (exit ${exit.status})` };
  if (exit.status === 0 && failed.length > 0) return { usable: false, lines: [], problem: `the auditor exited 0 with ${count(failed.length, "failing line")}` };
  if (exit.status === 1 && failed.length === 0) return { usable: false, lines: [], problem: "the auditor exited 1 with no failing line" };
  const summary = failed.length === 0 ? `the auditor printed the ${count(lines.length, "line")} the request calls for and exited 0` : `the auditor printed the ${count(lines.length, "line")} the request calls for and exited 1; ${count(failed.length, "line")} failed, listed below`;
  return { usable: true, lines, summary };
}

/**
 * The auditor's `doc:<constant>` lines, held to the keyword lines of Spec.lean: a line stays ok
 * only when the compiled doc string is, character for character, every sentence the text of
 * Spec.lean puts above that constant. This is what ties the `sentences` check, which reads text,
 * to what Lean compiled. Other lines pass through untouched.
 */
export function holdDocs(lines: readonly Check[], expected: ReadonlyMap<string, readonly string[]>): Check[] {
  return lines.map((line) => {
    if (!line.id.startsWith("doc:") || !line.ok) return line;
    const wanted = expected.get(line.id.slice("doc:".length)) ?? [];
    if (wanted.length === 1 && wanted[0] === line.detail) return line;
    const first = wanted[0];
    const detail =
      first === undefined
        ? "the gate asked for no doc string of this constant"
        : wanted.length > 1
          ? `the text of Spec.lean puts ${wanted.length} keyword lines above this constant; a constant has one doc string`
          : `the compiled doc string is not the keyword line of Spec.lean; compiled: ${JSON.stringify(line.detail)}; in the text: ${JSON.stringify(first)}`;
    return { id: line.id, ok: false, detail };
  });
}

function codePoint(char: string): string {
  return `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;
}

const TYPE_MISMATCH = /its type is `([^`]*)`, expected exactly `([^`]*)`/;

/**
 * Adds, to a failing `obligation:` line whose statement differs from the expected one only in
 * characters outside ASCII, which characters those are by code point. A Greek capital iota and a
 * Latin capital I print alike, so without this the two halves of the line read the same. Only
 * words are added: no line changes from ok to failing or back.
 */
export function noteLookAlikes(lines: readonly Check[]): Check[] {
  return lines.map((line) => {
    if (line.ok || !line.id.startsWith("obligation:")) return line;
    const found = TYPE_MISMATCH.exec(line.detail);
    if (found === null) return line;
    const actual = [...(found[1] ?? "")];
    const expected = [...(found[2] ?? "")];
    if (actual.length !== expected.length) return line;
    const differences = actual.flatMap((char, index) => (char === expected[index] ? [] : [{ index, char, wanted: expected[index] ?? "" }]));
    const plain = (char: string): boolean => (char.codePointAt(0) ?? 0) < 0x80;
    if (differences.length === 0 || differences.some((entry) => plain(entry.char) && plain(entry.wanted))) return line;
    const shown = differences.slice(0, 3).map((entry) => `character ${entry.index + 1} is ${codePoint(entry.char)} where ${codePoint(entry.wanted)} is expected`);
    const more = differences.length > 3 ? `, and ${differences.length - 3} more` : "";
    return { ...line, detail: `${line.detail}; the two differ only where a character is not ASCII: ${shown.join(", ")}${more}` };
  });
}

/** The constants of a statement that lie under the kit's prefix, in order of appearance. */
export function kitConstantsOf(type: TypeExpression, kitPrefix: string): string[] {
  if (typeof type === "string") return type === kitPrefix || type.startsWith(`${kitPrefix}.`) ? [type] : [];
  return "not" in type ? kitConstantsOf(type.not, kitPrefix) : type.app.flatMap((part) => kitConstantsOf(part, kitPrefix));
}

/**
 * Holds every accepted theorem whose statement names a kit constant (`Factory.Machine.Never`,
 * `Factory.FalseAsWritten`) to the kit: the line stays ok only when the kit module that declares
 * those constants was compiled into the tree.
 *
 * A second line of defence, kept on purpose. The auditor itself now refuses such a theorem: a
 * constant under the kit's prefix that a statement names must be declared in a kit module (its
 * `obligation` check; the gate's fixture `cases/lookalike-kit` fails there, in the auditor's own
 * words). This rule asks the same question another way, from what Lake compiled, and it can only
 * turn an ok line into a failing one. With an auditor that does its part it changes nothing; if
 * that check were ever lost, the look-alike would still not pass.
 *
 * Why it is enough by itself. Lake compiles a kit module exactly when a component module imports
 * it, and the auditor loads every component module with its imports into one environment, where a
 * second declaration of a name the kit module declares fails the load. So with the kit module
 * compiled, the constant in the statement is the kit's. Without it, the name is free for a
 * component file to give to anything.
 */
export function holdKitStatements(lines: readonly Check[], obligations: readonly AuditObligation[], kitCompiled: readonly string[], kitPrefix: string, statementsModule: string): Check[] {
  if (kitCompiled.includes(statementsModule)) return [...lines];
  const byLine = new Map<string, AuditObligation>(obligations.map((obligation) => [`obligation:${obligation.id}`, obligation]));
  return lines.map((line) => {
    const obligation = byLine.get(line.id);
    const named = obligation === undefined || !line.ok ? [] : kitConstantsOf(obligation.type, kitPrefix);
    const first = named[0];
    if (first === undefined) return line;
    return { id: line.id, ok: false, detail: `its statement names ${first}, and the kit module ${statementsModule} is not among the compiled modules, so that constant is not the kit's` };
  });
}
