// rows.ts on its command line, every path that runs no Lean: usage, refusals, answering blind,
// asking without a verdict, the person's choices, and a check that decides nothing while a row is
// unanswered. Generating and checking with Lean are in tests/lean/rows/.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NEXT_PATTERN } from "../../src/readback/direction.ts";
import { readRows, renderRows, type RowsRecord } from "../../src/rows/record.ts";
import { write } from "../readback/helpers.ts";
import { asRecord, BELL_ROWS, unanswered } from "./samples.ts";
import { bellWithRows, rows, VERDICT_WORDS, withRowsWorkspace } from "./helpers.ts";

const USAGE = /^usage: rows\.ts generate <component>/;

function readBack(dir: string): RowsRecord {
  const read = readRows(dir, "bell");
  if (!read.ok || read.value === null) throw new Error(read.ok ? "no rows.json" : read.problems.join("; "));
  return read.value;
}

test("usage: a malformed command line is exit 2 with the usage, and changes nothing", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    const before = renderRows(readBack(dir));
    for (const args of [
      [],
      ["guess", "bell"],
      ["ask"],
      ["ask", "bell", "extra"],
      ["answer", "bell", "--row", "1", "--says", "maybe", "--by", "p"],
      ["answer", "bell", "--row", "0", "--says", "allowed", "--by", "p"],
      ["answer", "bell", "--row", "1", "--says", "allowed"],
      ["answer", "bell", "--row", "1", "--says", "allowed", "--by", "p", "--keep"],
      ["generate", "bell", "--bound", "9"],
      ["generate", "bell", "--bound", "0"],
      ["generate", "bell", "--per-goal", "1"],
      ["resolve", "bell", "--row", "1", "--goal", "1", "--choice", "keep-lean", "--by", "p"],
      ["resolve", "bell", "--goal", "1", "--choice", "keep-lean", "--by", "p"],
      ["resolve", "bell", "--row", "1", "--choice", "without-rows", "--by", "p"],
      ["add", "bell", "--row", "press -> ring"],
    ]) {
      const outcome = rows(workspace, ...args);
      assert.equal(outcome.code, 2, args.join(" "));
      assert.match(outcome.stderr, USAGE, args.join(" "));
      assert.equal(outcome.stdout, "");
    }
    assert.deepEqual(rows(workspace, "ask", "ghost"), { code: 2, stdout: "", stderr: "rows: no such component: ghost\n" });
    assert.equal(rows(workspace, "ask", "Bell").code, 2);
    assert.equal(renderRows(readBack(dir)), before);
  });
});

test("ask: every unanswered row as a question, by number, and not one word of a verdict; it writes nothing", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    const outcome = rows(workspace, "ask", "bell");
    assert.deepEqual(outcome, {
      code: 0,
      stderr: "",
      stdout: [
        "Each row is a world (its flags), the calls that arrive in order, and the answers the component gives, one per call. Answer each blind: should this happen? Lean's verdict is shown only after every row is answered.",
        "ask row 1: pressed; press -> ring. Should this happen? (allowed or forbidden)",
        "ask row 2: pressed; press -> silent. Should this happen? (allowed or forbidden)",
        "ask row 3: not pressed; noise -> silent. Should this happen? (allowed or forbidden)",
        "ask row 4: not pressed; noise -> ring. Should this happen? (allowed or forbidden)",
        "ASK 4 rows; next: the person answers each, blind (rows.ts answer bell --row <k> --says allowed|forbidden --by <name>)",
        "",
      ].join("\n"),
    });
    for (const line of outcome.stdout.split("\n").filter((text) => text.startsWith("ask row"))) for (const word of VERDICT_WORDS) assert.doesNotMatch(line, word, line);
    assert.deepEqual(readdirSync(dir).sort(), ["Spec.lean", "factory.json", "goals.md", "lakefile.toml", "rows.json", "world.md"]);
    assert.equal(existsSync(workspace.transient), false, "ask writes nothing, not even under the transient directory");
    assert.match(rows(workspace, "ask", "bell").stdout, /^ask row 1:/m);
  });
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace);
    const none = rows(workspace, "ask", "bell");
    assert.equal(none.code, 1);
    assert.equal(none.stdout, "REFUSED ask bell has no behaviour rows; next: the main session generates them (rows.ts generate bell)\n");
  });
});

test("answer: one row at a time, under the name given, a draft marked as one; never twice", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    assert.deepEqual(rows(workspace, "answer", "bell", "--row", "2", "--says", "forbidden", "--by", "Ada"), { code: 0, stderr: "", stdout: "ok answer row 2: forbidden, answered by Ada; 3 rows still unanswered\n" });
    assert.deepEqual(rows(workspace, "answer", "bell", "--row", "1", "--says", "allowed", "--by", "a rehearsal", "--draft").stdout, "ok answer row 1: allowed, answered by a rehearsal (an agent's draft answer, not a person's); 2 rows still unanswered\n");
    const record = readBack(dir);
    assert.deepEqual({ ...record.rows[1]?.answer }, { says: "forbidden", by: "Ada", draft: false });
    assert.deepEqual({ ...record.rows[0]?.answer }, { says: "allowed", by: "a rehearsal", draft: true });
    // Blind: an answer writes no verdict.
    assert.equal(record.rows.every((row) => row.lean === null) && record.witnesses.length === 0, true);
    const again = rows(workspace, "answer", "bell", "--row", "2", "--says", "allowed", "--by", "Ada");
    assert.equal(again.code, 1);
    assert.equal(again.stdout, "REFUSED answer row 2 was answered already, by Ada; next: the person keeps that answer; once rows.ts check shows Lean's verdict, a disagreement is settled with rows.ts resolve bell --row 2\n");
    assert.equal(rows(workspace, "answer", "bell", "--row", "9", "--says", "allowed", "--by", "Ada").stdout, "REFUSED answer bell has no row 9; next: the main session asks again (rows.ts ask bell)\n");
    assert.deepEqual(rows(workspace, "answer", "bell", "--row", "3", "--says", "allowed", "--by", " Ada"), { code: 2, stdout: "", stderr: "rows: the name given to --by starts or ends with a space\n" });
    rows(workspace, "answer", "bell", "--row", "3", "--says", "allowed", "--by", "Ada");
    assert.equal(rows(workspace, "answer", "bell", "--row", "4", "--says", "forbidden", "--by", "Ada").stdout, "ok answer row 4: forbidden, answered by Ada; every row is answered; next: the main session runs rows.ts check bell\n");
    assert.equal(rows(workspace, "ask", "bell").stdout, "ASK nothing: every row of bell is answered; next: the main session runs rows.ts check bell\n");
  });
});

test("check decides nothing while a row is unanswered: no Lean runs and no verdict is printed or written", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    rows(workspace, "answer", "bell", "--row", "1", "--says", "allowed", "--by", "Ada");
    const before = renderRows(readBack(dir));
    const outcome = rows(workspace, "check", "bell");
    assert.equal(outcome.code, 1);
    const lines = outcome.stdout.trimEnd().split("\n");
    assert.deepEqual(lines, [
      "BLOCKED row 2 is not answered, so no row is compared with Lean yet; next: the person answers it blind (rows.ts ask bell, then rows.ts answer bell --row 2 --says allowed|forbidden --by <name>)",
      "BLOCKED row 3 is not answered, so no row is compared with Lean yet; next: the person answers it blind (rows.ts ask bell, then rows.ts answer bell --row 3 --says allowed|forbidden --by <name>)",
      "BLOCKED row 4 is not answered, so no row is compared with Lean yet; next: the person answers it blind (rows.ts ask bell, then rows.ts answer bell --row 4 --says allowed|forbidden --by <name>)",
      "ROWS blocked (3)",
    ]);
    for (const line of lines) for (const word of VERDICT_WORDS) assert.doesNotMatch(line, word, line);
    assert.equal(renderRows(readBack(dir)), before);
    assert.equal(existsSync(join(workspace.transient, "build")), false, "no scratch tree was made");
  });
});

test("check: a goal with no check in Check.lean blocks until the person approves it without rows", () => {
  withRowsWorkspace((workspace) => {
    const answered: RowsRecord = { ...unanswered(), rows: unanswered().rows.map((row) => ({ ...row, answer: { says: "allowed", by: "Ada", draft: false } })) };
    bellWithRows(workspace, answered);
    const outcome = rows(workspace, "check", "bell");
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stdout.split("\n")[0], "BLOCKED rows goal 1 has no check in Check.lean (Check.ok1 and Check.goal1), so no row can clear it; next: the person decides: approve goal 1 without rows (rows.ts resolve bell --goal 1 --choice without-rows --by <name>), or have the writer add its check to Check.lean");
    for (const line of outcome.stdout.trimEnd().split("\n")) assert.match(line, /^ROWS blocked|; next: the (writer|main session|person) /);
  });
});

test("resolve --goal: without rows, under the person's name; refused for a goal Check.lean has a check for", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace);
    assert.deepEqual(rows(workspace, "resolve", "bell", "--goal", "2", "--choice", "without-rows", "--by", "Ada"), {
      code: 0,
      stderr: "",
      stdout: "ok resolve goal 2: approved without rows by Ada; the record, the gate's rows line and the report say so; next: the main session runs rows.ts check bell once every row is answered\n",
    });
    assert.deepEqual(readBack(dir).unrowed.map((entry) => ({ ...entry })), [{ goal: 2, by: "Ada", draft: false }]);
    assert.equal(rows(workspace, "resolve", "bell", "--goal", "3", "--choice", "without-rows", "--by", "Ada").stdout, "REFUSED resolve factory.json lists no goal 3; next: the main session names a goal factory.json lists\n");
    write(dir, "Check.lean", "import Spec\nnamespace Check\ndef ok1 (w : Nat) (rs : List Bool) : Bool := true\nend Check\n");
    const refused = rows(workspace, "resolve", "bell", "--goal", "1", "--choice", "without-rows", "--by", "Ada");
    assert.equal(refused.code, 1);
    assert.equal(refused.stdout, "REFUSED resolve goal 1 has a check in Check.lean (Check.ok1), so rows can clear it; next: the main session generates rows for it (rows.ts generate bell) and asks the person each one blind\n");
    // Without rows, the check settles every goal by the person's word and runs no Lean.
    rows(workspace, "resolve", "bell", "--goal", "1", "--choice", "without-rows", "--by", "Ada", "--draft");
  });
});

test("resolve --row: a choice about Lean's last verdict on a row that disagrees, and nothing else", () => {
  withRowsWorkspace((workspace) => {
    const disagrees: RowsRecord = asRecord({ ...BELL_ROWS, rows: BELL_ROWS.rows.map((row) => (row.id === 2 && row.answer !== null ? { ...row, answer: { ...row.answer, says: "allowed" } } : row)) });
    const dir = bellWithRows(workspace, disagrees);
    assert.equal(rows(workspace, "resolve", "bell", "--row", "1", "--choice", "keep-lean", "--by", "Ada").stdout, "REFUSED resolve row 1: the answer and Lean's last verdict agree, or Lean did not decide it, so there is nothing to choose; next: the main session runs rows.ts check bell\n");
    const outcome = rows(workspace, "resolve", "bell", "--row", "2", "--choice", "keep-lean", "--by", "Ada");
    assert.deepEqual(outcome, { code: 0, stderr: "", stdout: "ok resolve row 2: Ada chose keep-lean about Lean's verdict forbidden; the row now counts as forbidden, Lean's verdict; next: the main session runs rows.ts check bell\n" });
    assert.deepEqual({ ...readBack(dir).rows[1]?.resolution }, { choice: "keep-lean", leanSaid: "forbidden", by: "Ada", draft: false });
    assert.match(rows(workspace, "resolve", "bell", "--row", "2", "--choice", "change-sentence", "--by", "Ada", "--draft").stdout, /^ok resolve row 2: Ada \(an agent's draft choice, not a person's\) chose change-sentence about Lean's verdict forbidden; the sentence goes back to the person/);
  });
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace, unanswered());
    assert.equal(rows(workspace, "resolve", "bell", "--row", "1", "--choice", "keep-lean", "--by", "Ada").stdout, "REFUSED resolve row 1 has no answer compared with Lean yet; next: the main session runs rows.ts check bell once every row is answered\n");
  });
});

test("add: refused before any Lean runs when the row cannot be read, and when there is nothing to add to", () => {
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace);
    assert.equal(rows(workspace, "add", "bell", "--row", "pressed; press -> ring", "--by", "Ada").stdout, "REFUSED add bell has no rows to add to yet; next: the main session generates them first (rows.ts generate bell)\n");
  });
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace, unanswered());
    assert.equal(rows(workspace, "add", "bell", "--row", "pressed; press, ring", "--by", "Ada").stdout, 'REFUSED add the row must read "<flags>; <calls> -> <answers>"; next: the person writes the row again\n');
    assert.equal(rows(workspace, "add", "bell", "--row", "press -> ring", "--by", "").code, 2);
  });
});

test("generate: refused before any Lean runs when no goal has a check, with a note for each goal", () => {
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace);
    const outcome = rows(workspace, "generate", "bell");
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.trimEnd().split("\n"), [
      "note goal 1 has no check in Check.lean (Check.ok1), so no row is generated for it; it is settled only by the person's choice without-rows (rows.ts resolve bell --goal 1 --choice without-rows --by <name>) or by a check the writer adds",
      "note goal 2 has no check in Check.lean (Check.ok2), so no row is generated for it; it is settled only by the person's choice without-rows (rows.ts resolve bell --goal 2 --choice without-rows --by <name>) or by a check the writer adds",
      "REFUSED generate no goal of bell has a check in Check.lean; next: the writer writes Check.lean: Check.World, Check.allowed, and Check.ok<N> with its theorem Check.goal<N> for each goal that fits the row form (factory-writing says how)",
    ]);
  });
});

test("frozen: no row is generated, added, answered or resolved, and the record stays as it is", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    write(dir, "frozen.sha256", "");
    const before = renderRows(readBack(dir));
    for (const args of [
      ["generate", "bell"],
      ["add", "bell", "--row", "pressed; press -> ring", "--by", "Ada"],
      ["answer", "bell", "--row", "1", "--says", "allowed", "--by", "Ada"],
      ["resolve", "bell", "--goal", "1", "--choice", "without-rows", "--by", "Ada"],
      ["resolve", "bell", "--row", "1", "--choice", "keep-lean", "--by", "Ada"],
    ]) {
      const outcome = rows(workspace, ...args);
      assert.equal(outcome.code, 1, args.join(" "));
      assert.match(outcome.stdout, new RegExp(`^REFUSED ${args[0] ?? ""} the goals of bell are frozen, and so are the rows they were approved with; next: the person thaws the component first`), args.join(" "));
      assert.match(outcome.stdout, NEXT_PATTERN);
    }
    assert.equal(renderRows(readBack(dir)), before);
  });
});

test("a damaged record is refused with the person to decide, never repaired", () => {
  withRowsWorkspace((workspace) => {
    const dir = bellWithRows(workspace, unanswered());
    write(dir, "rows.json", renderRows(unanswered()).replace('"bound": 4', '"bound": 3'));
    for (const args of [["ask", "bell"], ["answer", "bell", "--row", "1", "--says", "allowed", "--by", "Ada"]]) {
      const outcome = rows(workspace, ...args);
      assert.equal(outcome.code, 1);
      assert.match(outcome.stdout, /^REFUSED (ask|answer) rows\.json cannot be used: rows\.json: the checksum does not match the content, so something other than rows\.ts changed the file; next: the person decides whether rows\.json is restored from version control or deleted/);
    }
  });
});
