// Behaviour rows on real Lean. On a thawed copy of the sample: the rows are generated and asked
// blind, with no verdict anywhere a reader of the session could see it before the last answer;
// Lean decides each row and a tool compares; a disagreement blocks the freeze until the person
// chooses; the rows then clear the freeze, and the proof gate decides every frozen row again.
// Planted: a lazy set of rows (all forbidden) is refused; a goal weakened after the freeze, with
// the records forged around it, is caught by the gate's rows; a goal that does not fit the row form
// sits beside one that does, approved without rows. And the second shape of goal, the turnstile,
// whose rows are decided through one more call.
//
// The answers here are an agent's, marked as drafts: no person answered anything.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkRows, hintFor, runTable } from "../../../src/rows/check.ts";
import { renderRows, writeRows, type RowsRecord } from "../../../src/rows/record.ts";
import { dropScratch } from "../../../src/rows/scratch.ts";
import { defaultPaths } from "../../../src/gate/run-gate.ts";
import { check, failing, lastLine, withTransient } from "../sample/helpers.ts";
import { asked, blockedRows, drop, edit, forgeRecordsAround, freeze, gate, literalAnswer, place, record, REHEARSAL, rows, SAMPLE, thawedSample, transientEntries, TURNSTILE } from "./harness.ts";

const VERDICT_WORDS = [/Lean:/, /forbidden by/, /allowed:/, /witness/i, /goal [0-9]/];

test("the sample: asked blind, decided by Lean, compared by a tool; a mismatch blocks the freeze until the person chooses; then the rows clear it and the gate decides them again", () => {
  const at = thawedSample();
  try {
    // Generate: the rows to ask, unanswered, and no verdict anywhere.
    const generated = rows(at, "generate", "bell");
    assert.equal(generated.code, 0, generated.stdout);
    assert.match(lastLine(generated.stdout), /^ROWS generated for bell: 14 new rows from every history of at most 4 calls \(62 worlds\); 14 of 14 rows unanswered; next: the main session asks the person each row blind \(rows\.ts ask bell\), and shows no verdict before every row is answered$/);
    const fresh = record(at);
    assert.equal(fresh.rows.every((row) => row.answer === null && row.lean === null), true);
    assert.deepEqual(fresh.witnesses, []);
    assert.deepEqual(transientEntries(at), ["build"], "the scratch tree is gone and nothing else was written under the transient directory");
    for (const line of generated.stdout.split("\n")) for (const word of VERDICT_WORDS) assert.doesNotMatch(line, word, line);

    // Ask: the questions only.
    const questions = rows(at, "ask", "bell");
    const list = asked(questions);
    assert.equal(list.length, 14);
    for (const { words } of list) for (const word of VERDICT_WORDS) assert.doesNotMatch(words, word, words);

    // Check before the last answer: no Lean runs, no verdict is printed or written.
    const first = list[0];
    assert.ok(first !== undefined);
    assert.equal(rows(at, "answer", "bell", "--row", String(first.id), "--says", literalAnswer(first.words), "--by", REHEARSAL, "--draft").code, 0);
    const early = rows(at, "check", "bell");
    assert.equal(early.code, 1);
    assert.equal(lastLine(early.stdout), "ROWS blocked (13)");
    for (const line of early.stdout.split("\n")) for (const word of VERDICT_WORDS) assert.doesNotMatch(line, word, line);
    assert.equal(record(at).rows.every((row) => row.lean === null), true);
    assert.deepEqual(transientEntries(at), ["build"]);

    for (const { id, words } of list.slice(1)) assert.equal(rows(at, "answer", "bell", "--row", String(id), "--says", literalAnswer(words), "--by", REHEARSAL, "--draft").code, 0);

    // Lean decides: the literal reading misses that a bell answers each call before it sees the next.
    const decided = rows(at, "check", "bell");
    assert.equal(decided.code, 1, decided.stdout);
    const mismatches = blockedRows(decided);
    assert.equal(mismatches.length, 2, decided.stdout);
    assert.match(decided.stdout, /^BLOCKED row [0-9]+ "pressed; press, press -> silent, ring": asked blind, the rows tests, no person answered \(an agent's draft answer, not a person's\) said allowed; Lean: forbidden by goal 1 \(an implementation that gives this row first answers "press -> silent", and goal 1 forbids that\); next: the person picks keep-lean, change-lean or change-sentence for row [0-9]+ \(rows\.ts resolve bell --row [0-9]+ --choice <choice> --by <name>\)$/m);
    assert.match(decided.stdout, /^BLOCKED row [0-9]+ "pressed; noise, press -> ring, silent": .* Lean: forbidden by goal 2 \(an implementation that gives this row first answers "noise -> ring", and in the world "not pressed" goal 2 forbids that\); next: the person /m);
    assert.equal(lastLine(decided.stdout), "ROWS blocked (2)");
    // Every row now carries the hint Lean's proof is built from: the verdicts are shown, and every row was answered first.
    assert.equal(record(at).rows.every((row) => row.lean !== null), true);

    // A mismatch blocks the freeze.
    const blocked = freeze(at, "--approved-by", REHEARSAL, "--draft-answers");
    assert.equal(blocked.code, 1);
    assert.equal(lastLine(blocked.stdout), "NOT FROZEN bell (2 refusals)");

    // The person (here a rehearsal, marked as a draft) keeps the Lean on both.
    for (const id of mismatches) assert.equal(rows(at, "resolve", "bell", "--row", String(id), "--choice", "keep-lean", "--by", REHEARSAL, "--draft").code, 0);
    const clear = rows(at, "check", "bell");
    assert.equal(clear.code, 0, clear.stdout);
    assert.equal(lastLine(clear.stdout), "ROWS clear: 2 of 2 goals clear through rows, 14 rows answered, every one Lean decided agrees (allowed rows checked up to 4 calls)");

    // An agent's draft is frozen only on purpose.
    const refused = freeze(at, "--approved-by", REHEARSAL);
    assert.equal(refused.code, 1);
    assert.match(refused.stdout, /^REFUSED rows 14 answers and 2 choices are an agent's draft, not a person's; next: the person answers the rows themselves, or freezes a draft knowingly/m);
    const frozen = freeze(at, "--approved-by", REHEARSAL, "--draft-answers");
    assert.equal(frozen.code, 0, frozen.stdout);
    assert.match(lastLine(frozen.stdout), /^FROZEN bell: 5 files hashed into frozen\.sha256/);

    // The gate decides every frozen row again, as answered.
    const run = gate(at, "rows");
    assert.match(lastLine(run.stdout), /^VERDICT green$/m);
    const rowsLine = check(run.verdict, "rows");
    assert.equal(rowsLine.ok, true);
    assert.match(rowsLine.detail, /^14 of 14 rows decided again by Lean, each as answered at the freeze \(allowed rows up to 4 calls\); goal 1: 4 forbidden by it, rows [0-9]+ and [0-9]+ on either side of its line; goal 2: 3 forbidden by it, rows [0-9]+ and [0-9]+ on either side of its line; answered by the rows tests, no person answered \(14 of 14 answers are an agent's draft, not a person's\); the Lean was kept after a mismatch on rows [0-9]+, [0-9]+ /);
    for (const id of ["obligation:decides:1", "obligation:decides:2", ...Array.from({ length: 14 }, (_, i) => `obligation:row:${i + 1}`)]) assert.equal(check(run.verdict, id).ok, true, id);
    // And rows.json is no input of the gate: what it holds after the freeze changes no verdict.
    assert.equal(run.verdict.checks.some((line) => line.detail.includes("rows.json")), false);
  } finally {
    drop(at);
  }
});

test("planted: a lazy set of rows, every one forbidden, clears nothing and does not freeze", () => {
  const at = thawedSample();
  try {
    assert.equal(rows(at, "generate", "bell").code, 0);
    const full = record(at);
    // Only the rows Lean forbids, answered forbidden: what a generator that asks only about obviously bad behaviour leaves.
    const table = withTransient(at.transient, () => runTable("bell", defaultPaths(at.components), [1, 2], full.bound));
    const forbidden = full.rows.filter((row) => table.table !== null && hintFor(table.table, row, []).verdict === "forbidden");
    dropScratch(table.scratch, false);
    assert.ok(forbidden.length >= 5);
    const lazy: RowsRecord = { ...full, rows: forbidden.map((row, i) => ({ ...row, id: i + 1, answer: { says: "forbidden", by: REHEARSAL, draft: true } })) };
    assert.equal(writeRows(at.dir, lazy), null);
    const checked = rows(at, "check", "bell");
    assert.equal(checked.code, 1);
    assert.match(checked.stdout, /^BLOCKED rows the behaviours of one call press -> ring; noise -> silent are not answered in agreement with Lean \(goals 1 and 2\); next: the main session generates rows again/m);
    assert.match(checked.stdout, /^BLOCKED rows goal 1 has [0-9]+ forbidden rows and no allowed row one call or one answer away, in agreement with Lean; next: the main session generates rows again \(rows\.ts generate bell\); if none is allowed, no implementation may meet every goal, and the person decides$/m);
    assert.match(checked.stdout, /^BLOCKED rows goal 2 has [0-9]+ forbidden rows? and no allowed row one call or one answer away/m);
    assert.equal(lastLine(checked.stdout), "ROWS blocked (3)");
    const refused = freeze(at, "--approved-by", REHEARSAL, "--draft-answers");
    assert.equal(lastLine(refused.stdout), "NOT FROZEN bell (3 refusals)");
  } finally {
    drop(at);
  }
});

test("planted: goal 1 weakened after the freeze to \"at most once\", with frozen.sha256 and approval.json forged around it, is caught by the gate's rows", () => {
  const at = place(SAMPLE, "bell");
  try {
    edit(at.dir, "Spec.lean", "∀ w : World, Call.press ∈ w.calls → h.rings w.calls = 1", "∀ w : World, Call.press ∈ w.calls → h.rings w.calls ≤ 1");
    edit(at.dir, "Check.lean", "!(w.calls.contains .press) || ringCount rs == 1", "!(w.calls.contains .press) || decide (ringCount rs ≤ 1)");
    // The writer's proofs follow the weaker goal: nothing but the rows stands in the way.
    edit(at.dir, "Bridge.lean", "  simpa [Handler.rings, start, arrives] using count\n", "  have one : h.rings w.calls = 1 := by simpa [Handler.rings, start, arrives] using count\n  omega\n");
    forgeRecordsAround(at.dir);
    const run = gate(at, "weakened");
    assert.equal(lastLine(run.stdout), "VERDICT red");
    // Every other line holds: the files match the forged records, the approval reads, the goals are proven.
    for (const id of ["frozen", "approval", "build", "goals", "wrong-versions", "obligation:decides:1", "obligation:decides:2"]) assert.equal(check(run.verdict, id).ok, true, id);
    assert.deepEqual(failing(run.verdict).filter((id) => !id.startsWith("obligation:row:")), ["rows"]);
    const detail = check(run.verdict, "rows").detail;
    assert.match(detail, /"pressed; press -> silent": sample draft, no person answered it, an agent's draft, answered forbidden at the freeze, and Lean no longer shows it forbidden by goal 1 \(Rows\.lean:[0-9]+: /);
    assert.match(detail, /"pressed; press, press -> silent, ring": sample draft, no person answered it, an agent's draft, answered allowed at the freeze and kept the Lean's forbidden, and Lean no longer shows it forbidden by goal 1/);
    assert.match(detail, /"pressed; press, press, press -> silent, silent, silent": .* answered forbidden at the freeze, and Lean no longer shows it forbidden by goal 1/);
  } finally {
    drop(at);
  }
});

test("partial: goal 2 has no check, sits beside goal 1, and is approved without rows, which the record, the rows line and the gate say", () => {
  const at = thawedSample();
  try {
    // Check.lean without goal 2's check; Wrong.lean proves goal 2 broken from its own history.
    edit(at.dir, "Check.lean", "/-- Goal 2 on one history. -/\ndef ok2 (w : World) (rs : List Response) : Bool :=\n  w.pressed || ringCount rs == 0\n\n", "");
    const check2 = /theorem goal2 : Factory\.Decides[\s\S]*?simp \[Handler\.rings, ringsFrom_eq, hk\]\n\n/.exec(readText(at.dir, "Check.lean"))?.[0] ?? "";
    assert.notEqual(check2, "");
    edit(at.dir, "Check.lean", check2, "");
    edit(at.dir, "Wrong.lean", "  Factory.not_of_check Check.goal2 Wrong.ringsOnNoise ({ calls := [Spec.Call.noise], pressed := false } : Check.World) (by decide +kernel) (by decide +kernel)", "  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)");
    const generated = rows(at, "generate", "bell");
    assert.equal(generated.code, 0, generated.stdout);
    assert.match(generated.stdout, /^note goal 2 has no check in Check\.lean \(Check\.ok2\), so no row is generated for it; it is settled only by the person's choice without-rows/m);
    for (const { id, words } of asked(rows(at, "ask", "bell"))) rows(at, "answer", "bell", "--row", String(id), "--says", literalAnswer(words), "--by", REHEARSAL, "--draft");
    const before = rows(at, "check", "bell");
    assert.match(before.stdout, /^BLOCKED rows goal 2 has no check in Check\.lean \(Check\.ok2 and Check\.goal2\), so no row can clear it; next: the person decides: approve goal 2 without rows/m);
    assert.equal(rows(at, "resolve", "bell", "--goal", "2", "--choice", "without-rows", "--by", REHEARSAL, "--draft").code, 0);
    // A row only goal 2 forbids is allowed by the goals rows clear: the person sees that, and keeps it or not.
    const decided = rows(at, "check", "bell");
    for (const id of blockedRows(decided)) assert.equal(rows(at, "resolve", "bell", "--row", String(id), "--choice", "keep-lean", "--by", REHEARSAL, "--draft").code, 0);
    const clear = rows(at, "check", "bell");
    assert.equal(clear.code, 0, clear.stdout);
    assert.match(clear.stdout, /^ok rows goal 2: approved without rows by the rows tests, no person answered \(an agent's draft choice, not a person's\); only its reading speaks for it, and the reading only blocks$/m);
    assert.match(lastLine(clear.stdout), /^ROWS clear: 1 of 2 goals clear through rows and 1 approved without rows, [0-9]+ rows answered/);
    assert.equal(freeze(at, "--approved-by", REHEARSAL, "--draft-answers").code, 0);
    const run = gate(at, "partial");
    assert.equal(lastLine(run.stdout), "VERDICT green", failing(run.verdict).join(", "));
    assert.equal(run.verdict.checks.some((line) => line.id === "obligation:decides:2"), false);
    assert.match(check(run.verdict, "rows").detail, /; goal 2: approved without rows by the rows tests, no person answered \(an agent's draft, not a person's\); /);
  } finally {
    drop(at);
  }
});

test("the second shape of goal: the turnstile's rows, some decided through one more call, are decided by Lean and clear", () => {
  const at = place(TURNSTILE, "turnstile");
  try {
    const generated = rows(at, "generate", "turnstile");
    assert.equal(generated.code, 0, generated.stdout);
    // Answered as Lean decides them, to show that every verdict, those through one more call too, compiles and clears.
    const table = withTransient(at.transient, () => runTable("turnstile", defaultPaths(at.components), [1, 2], record(at).bound));
    assert.ok(table.table !== null, table.problem ?? "");
    const verdicts = new Map(record(at).rows.map((row) => [row.id, table.table === null ? "undecided" : hintFor(table.table, row, []).verdict]));
    const throughNext = record(at).rows.filter((row) => {
      if (table.table === null) return false;
      const hint = hintFor(table.table, row, []);
      return hint.verdict === "forbidden" && hint.next !== undefined;
    });
    dropScratch(table.scratch, false);
    assert.ok(throughNext.length > 0, "a row is decided through one more call");
    for (const [id, verdict] of verdicts) rows(at, "answer", "turnstile", "--row", String(id), "--says", verdict === "forbidden" ? "forbidden" : "allowed", "--by", REHEARSAL, "--draft");
    const checked = withTransient(at.transient, () => checkRows(at.dir, "turnstile", defaultPaths(at.components)));
    assert.equal(checked.blocked, 0, checked.lines.join("\n"));
    assert.match(checked.lines.join("\n"), /no part of it breaks a goal, but whatever an implementation that gives it answers to one more [a-z]+, unlocked or locked, goal [12] is broken on that longer history/);
    assert.match(checked.lines.at(-1) ?? "", /^ROWS clear: 2 of 2 goals clear through rows/);
    assert.equal(renderRows(checked.record as RowsRecord).includes('"next"'), true);
  } finally {
    drop(at);
  }
});

function readText(dir: string, file: string): string {
  return readFileSync(join(dir, file), "utf8");
}
