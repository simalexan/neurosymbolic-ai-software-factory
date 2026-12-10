// The comparison lines of `rows.ts check`: who said what, Lean's verdict and how Lean came to it,
// and who acts next when the two disagree. Each line is built by a tool, never by the session.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRow, who } from "../../src/rows/check.ts";
import type { Hint, Row } from "../../src/rows/record.ts";
import { NEXT_PATTERN } from "../../src/readback/direction.ts";
import { NOT_PRESSED, PRESSED } from "./samples.ts";
import { NOISE, PRESS, RING, SILENT } from "./helpers.ts";

function row(calls: string[], answers: string[], says: "allowed" | "forbidden", world: Row["world"] = PRESSED, extra: Partial<Row> = {}): Row {
  return { id: 7, origin: "generated", world, calls, answers, answer: { says, by: "Ada", draft: false }, resolution: null, lean: null, ...extra };
}

const FORBIDDEN_1: Hint = { verdict: "forbidden", goal: 1, prefix: 1, world: PRESSED };
const ALLOWED: Hint = { verdict: "allowed", witness: 1 };

test("agreement: the answer, Lean's verdict and, for a row forbidden through a part of it, how", () => {
  assert.deepEqual(compareRow(row([PRESS], [SILENT], "forbidden"), FORBIDDEN_1, false, 4, [1, 2], "bell"), { line: 'ok row 7 "pressed; press -> silent": Ada said forbidden; Lean: forbidden by goal 1', blocked: false });
  assert.deepEqual(compareRow(row([PRESS], [RING], "allowed"), ALLOWED, false, 4, [1, 2], "bell"), {
    line: 'ok row 7 "pressed; press -> ring": Ada said allowed; Lean: allowed: an implementation that meets goals 1 and 2 on every history of at most 4 calls gives it (checked up to 4 calls)',
    blocked: false,
  });
  const prefix = compareRow(row([PRESS, PRESS], [SILENT, RING], "forbidden"), FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.equal(prefix?.line, 'ok row 7 "pressed; press, press -> silent, ring": Ada said forbidden; Lean: forbidden by goal 1 (an implementation that gives this row first answers "press -> silent", and goal 1 forbids that)');
  const otherWorld = compareRow(row([NOISE, PRESS], [RING, SILENT], "forbidden"), { verdict: "forbidden", goal: 2, prefix: 1, world: NOT_PRESSED }, false, 4, [1, 2], "bell");
  assert.equal(otherWorld?.line, 'ok row 7 "pressed; noise, press -> ring, silent": Ada said forbidden; Lean: forbidden by goal 2 (an implementation that gives this row first answers "noise -> ring", and in the world "not pressed" goal 2 forbids that)');
  const next: Hint = { verdict: "forbidden", goal: 1, prefix: 0, world: [], next: { call: PRESS, answers: [RING, SILENT], worlds: [PRESSED, PRESSED] } };
  assert.match(compareRow(row([], [], "forbidden"), next, false, 4, [1], "bell")?.line ?? "", /no part of it breaks a goal, but whatever an implementation that gives it answers to one more press, ring or silent, goal 1 is broken on that longer history/);
});

test("a disagreement blocks and goes to the person, with the line to run; a choice about that verdict settles it as chosen", () => {
  const asked = row([PRESS, PRESS], [SILENT, RING], "allowed");
  const blocked = compareRow(asked, FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.equal(blocked?.blocked, true);
  assert.equal(blocked?.line, 'BLOCKED row 7 "pressed; press, press -> silent, ring": asked blind, Ada said allowed; Lean: forbidden by goal 1 (an implementation that gives this row first answers "press -> silent", and goal 1 forbids that); next: the person picks keep-lean, change-lean or change-sentence for row 7 (rows.ts resolve bell --row 7 --choice <choice> --by <name>)');
  assert.match(blocked?.line ?? "", NEXT_PATTERN);
  const kept = compareRow({ ...asked, resolution: { choice: "keep-lean", leanSaid: "forbidden", by: "Ada", draft: false } }, FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.deepEqual([kept?.blocked, kept?.line.endsWith("; Ada kept the Lean after seeing it")], [false, true]);
  const lean = compareRow({ ...asked, resolution: { choice: "change-lean", leanSaid: "forbidden", by: "Ada", draft: false } }, FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.match(lean?.line ?? "", /Ada chose change-lean; next: the writer changes the Lean of goal 1 in Spec\.lean so that this row is allowed; then the read-back and the rows are checked again$/);
  const sentence = compareRow({ ...asked, resolution: { choice: "change-sentence", leanSaid: "forbidden", by: "Ada", draft: false } }, FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.match(sentence?.line ?? "", /Ada chose change-sentence; next: the person rewrites goal 1 in goals\.md; then the writer translates it again$/);
  // A choice about another verdict than Lean's now is no choice about this one.
  const stale = compareRow({ ...asked, resolution: { choice: "keep-lean", leanSaid: "allowed", by: "Ada", draft: false } }, FORBIDDEN_1, false, 4, [1, 2], "bell");
  assert.equal(stale?.blocked, true);
});

test("an agent's draft is said to be one wherever its answer or choice is quoted", () => {
  const draft = { ...row([PRESS], [SILENT], "allowed"), answer: { says: "allowed" as const, by: "a rehearsal", draft: true }, resolution: { choice: "keep-lean" as const, leanSaid: "forbidden" as const, by: "a rehearsal", draft: true } };
  const line = compareRow(draft, FORBIDDEN_1, false, 4, [1, 2], "bell")?.line ?? "";
  assert.match(line, /a rehearsal \(an agent's draft answer, not a person's\) said allowed/);
  assert.match(line, /a rehearsal \(an agent's draft choice, not a person's\) kept the Lean after seeing it/);
  assert.equal(who("Ada", false), "Ada");
});

test("a row Lean did not decide is compared with nothing; a verdict that did not compile is the tool's fault", () => {
  assert.equal(compareRow(row([PRESS], [RING], "forbidden"), { verdict: "undecided" }, false, 4, [1], "bell")?.line, 'ok row 7 "pressed; press -> ring": not decided by Lean up to 4 calls (no part of it breaks a goal, and the tool found no implementation that gives it and meets every goal); Ada\'s answer, forbidden, is kept and compared with nothing');
  const failed = compareRow(row([PRESS], [RING], "allowed"), ALLOWED, true, 4, [1], "bell");
  assert.deepEqual(failed, { line: 'BLOCKED row 7 "pressed; press -> ring": the tool\'s verdict (allowed) did not check in Lean; next: the main session reports a fault of the rows tool with this line', blocked: true });
  assert.equal(compareRow({ ...row([PRESS], [RING], "allowed"), answer: null }, ALLOWED, false, 4, [1], "bell"), null);
});
