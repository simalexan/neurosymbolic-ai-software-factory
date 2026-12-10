// The freeze and the rows, without Lean: the freeze takes what Lean decided from its rows step (a
// stand-in here; src/rows/check.ts in the tool), refuses while the rows block, refuses an agent's
// draft answer unless asked to freeze a draft, and writes the rows into approval.json and rows.json.
import assert from "node:assert/strict";
import { test } from "node:test";
import { run as runFreezeBin, type RowsDecider } from "../../bin/freeze.ts";
import { readApproval, NO_ROWS, parseApproval } from "../../src/readback/approval.ts";
import { readRows, type RowsRecord } from "../../src/rows/record.ts";
import { read, readBackAll, write, type Workspace } from "../readback/helpers.ts";
import { asRecord, BELL_ROWS } from "./samples.ts";
import { bellWithRows, withRowsWorkspace } from "./helpers.ts";

function decided(record: RowsRecord | null, lines: readonly string[] = ["ROWS clear: (a stand-in for Lean in the fast tests)"], blocked = 0): RowsDecider {
  return () => ({ lines, blocked, record });
}

function freezeWith(workspace: Workspace, decider: RowsDecider, ...extra: string[]): { code: number; stdout: string; stderr: string } {
  return runFreezeBin(["bell", "--approved-by", "the person", ...extra, "--components-dir", workspace.components], decider);
}

const DRAFTED: RowsRecord = asRecord({ ...BELL_ROWS, rows: BELL_ROWS.rows.map((row) => ({ ...row, answer: row.answer === null ? null : { ...row.answer, by: "a rehearsal", draft: true } })) });

test("the freeze writes the rows Lean decided into approval.json and rows.json", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    readBackAll(workspace);
    const outcome = freezeWith(workspace, decided(asRecord(BELL_ROWS)));
    assert.equal(outcome.code, 0, outcome.stdout);
    assert.match(outcome.stdout, /^ROWS clear: \(a stand-in for Lean in the fast tests\)$/m);
    const approval = readApproval(dir);
    assert.equal(approval.ok, true);
    if (approval.ok) assert.deepEqual(JSON.parse(JSON.stringify(approval.value.rows)), JSON.parse(JSON.stringify(BELL_ROWS)));
    const rows = readRows(dir, "bell");
    assert.equal(rows.ok && rows.value !== null && rows.value.rows.length, 4);
  });
});

test("refused: rows that block, a rows step that decided nothing, and an agent's draft without DRAFT=1", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    readBackAll(workspace);
    const blocked = freezeWith(workspace, decided(null, ["BLOCKED row 2 \"pressed; press -> silent\": asked blind, the person said allowed; Lean: forbidden by goal 1; next: the person picks keep-lean, change-lean or change-sentence for row 2", "ROWS blocked (1)"], 1));
    assert.equal(blocked.code, 1);
    assert.match(blocked.stdout, /^NOT FROZEN bell \(1 refusal\)$/m);
    const nothing = freezeWith(workspace, decided(null));
    assert.match(nothing.stdout, /^REFUSED rows Lean decided no row; next: the main session runs rows\.ts check bell and relays its lines$/m);
    const draft = freezeWith(workspace, decided(DRAFTED));
    assert.equal(draft.code, 1);
    assert.match(draft.stdout, /^REFUSED rows 4 answers are an agent's draft, not a person's; next: the person answers the rows themselves, or freezes a draft knowingly: make freeze COMPONENT=bell APPROVED_BY="<a name that says it is a draft>" DRAFT=1$/m);
    assert.match(draft.stdout, /^NOT FROZEN bell \(1 refusal\)$/m);
    assert.equal(readApproval(dir).ok, false, "nothing was written");
    // With DRAFT=1 the draft is frozen, and the line says what was accepted.
    const accepted = freezeWith(workspace, decided(DRAFTED), "--draft-answers");
    assert.equal(accepted.code, 0, accepted.stdout);
    assert.match(accepted.stdout, /^ok rows draft answers accepted \(DRAFT=1\): 4 answers are an agent's draft, not a person's$/m);
    // --draft-answers belongs to a freeze, not to a thaw.
    assert.equal(runFreezeBin(["bell", "--thaw", "--draft-answers", "--approved-by", "x", "--components-dir", workspace.components]).code, 2);
  });
});

test("a factory.json the freeze refuses is one refusal: the rows step is not run on it", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    readBackAll(workspace);
    write(dir, "factory.json", "{}\n");
    let asked = false;
    const outcome = freezeWith(workspace, () => {
      asked = true;
      return { lines: [], blocked: 0, record: null };
    });
    assert.equal(asked, false);
    assert.equal(outcome.stdout.split("\n").filter((line) => line.startsWith("REFUSED rows")).length, 0);
  });
});

test("an approval written before rows is refused as out of date, with the person to thaw and freeze again", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    readBackAll(workspace);
    assert.equal(freezeWith(workspace, decided(asRecord(BELL_ROWS))).code, 0);
    const value = JSON.parse(read(dir, "approval.json")) as Record<string, unknown>;
    delete value["rows"];
    const parsed = parseApproval(`${JSON.stringify(value, null, 2)}\n`, "bell");
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.equal(parsed.problems.includes(NO_ROWS), true, parsed.problems.join("; "));
    assert.equal(NO_ROWS, "approval.json holds no behaviour rows: a freeze from before rows wrote it, and only rows clear a goal now; the person thaws the component and freezes it again");
  });
});
