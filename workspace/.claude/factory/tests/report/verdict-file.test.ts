// The strict reader of a verdict file: the two fixture verdicts read back exactly, and every way
// a file can fail to be a verdict of the expected gate for the expected component.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseVerdict, readVerdictFile } from "../../src/report/verdict-file.ts";
import { stableStringify } from "../../src/util/stable-json.ts";
import { assertClearLines, withTempDir } from "../component/helpers.ts";
import { evidenceVerdict, proofVerdict } from "./helpers.ts";

const PROOF = { component: "bell", gate: "proof" } as const;
const EVIDENCE = { component: "bell", gate: "evidence" } as const;

/** The problems of the proof verdict after `change` edited a plain copy of it. A damaged verdict must never be accepted. */
function problemsOf(change: (verdict: any) => void): string[] {
  const copy = structuredClone(proofVerdict()) as any;
  change(copy);
  const parsed = parseVerdict(JSON.stringify(copy), PROOF);
  assert.equal(parsed.ok, false, "a damaged verdict was accepted");
  const problems = parsed.ok ? [] : parsed.problems;
  assertClearLines(problems);
  return problems;
}

test("a verdict as the gate writes it reads back exactly", () => {
  for (const [verdict, expected] of [
    [proofVerdict(), PROOF],
    [evidenceVerdict(), EVIDENCE],
  ] as const) {
    const parsed = parseVerdict(stableStringify(verdict), expected);
    assert.ok(parsed.ok);
    assert.deepEqual(parsed.value, verdict);
  }
});

test("refused: not JSON, not an object, a key twice, an unknown key, a missing key", () => {
  assert.deepEqual(parseVerdict("green", PROOF), { ok: false, problems: ["proof verdict is not strict JSON: unexpected character at line 1, column 1"] });
  assert.deepEqual(parseVerdict("[]", PROOF), { ok: false, problems: ["proof verdict: the file must be an object, found []"] });
  assert.deepEqual(parseVerdict('{"factory":1,"factory":1}', PROOF), { ok: false, problems: ['proof verdict is not strict JSON: duplicate key "factory" in the top-level object at line 1, column 14'] });
  assert.deepEqual(problemsOf((verdict) => (verdict.note = "trust me")), ["proof verdict: note is an unknown key"]);
  for (const key of ["factory", "component", "gate", "verdict", "level", "checks", "goals", "wrong", "answers", "lean", "inputs"]) {
    assert.deepEqual(problemsOf((verdict) => delete verdict[key]), [`proof verdict: ${key} is missing`], key);
  }
});

test("refused: a verdict for another component or of the other gate", () => {
  assert.deepEqual(problemsOf((verdict) => (verdict.component = "ledger")), ['proof verdict: it is a verdict for the component "ledger", not for "bell"']);
  assert.deepEqual(parseVerdict(stableStringify(evidenceVerdict()), PROOF), { ok: false, problems: ["proof verdict: it is a verdict of the evidence gate, not of the proof gate"] });
  assert.deepEqual(parseVerdict(stableStringify(proofVerdict()), EVIDENCE), { ok: false, problems: ["evidence verdict: it is a verdict of the proof gate, not of the evidence gate"] });
});

test("refused: a value outside what a gate writes", () => {
  assert.deepEqual(problemsOf((verdict) => (verdict.factory = 2)), ["proof verdict: factory must be 1, found 2"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.verdict = "GREEN")), ['proof verdict: verdict must be one of "green", "red", found "GREEN"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.verdict = true)), ["proof verdict: verdict must be a string, found true"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.level = "strict")), ['proof verdict: level must be one of "standard", "paranoid", found "strict"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.gate = "final")), ['proof verdict: gate must be one of "proof", "evidence", "connect", found "final"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.lean = "")), ["proof verdict: lean must not be empty"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.inputs = "abc")), ['proof verdict: inputs must be 64 lowercase hexadecimal digits, found "abc"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.inputs = verdict.inputs.toUpperCase())).length, 1);
});

test("refused: a malformed check, goal, wrong version or answer", () => {
  assert.deepEqual(problemsOf((verdict) => (verdict.checks = "all fine")), ['proof verdict: checks must be a list, found "all fine"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.checks[0].ok = "true")), ['proof verdict: checks[0].ok must be true or false, found "true"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.checks[0].id = "")), ["proof verdict: checks[0].id must not be empty"]);
  assert.deepEqual(problemsOf((verdict) => delete verdict.checks[1].detail), ["proof verdict: checks[1].detail is missing"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.checks[1].duration = 12)), ["proof verdict: checks[1].duration is an unknown key"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.goals[0].status = "verified")), ['proof verdict: goals[0].status must be one of "proven", "false as written", "refuted for this implementation", "unproven", found "verified"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.goals[0].id = 0)), ["proof verdict: goals[0].id must be a whole number from 1 up, found 0"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.goals[1].id = 1)), ['proof verdict: a goal id is used more than once: goals[0].id "1", goals[1].id "1"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.wrong[0].proven = 1)), ["proof verdict: wrong[0].proven must be true or false, found 1"]);
  assert.deepEqual(problemsOf((verdict) => (verdict.wrong[1].name = "noDedupe")), ['proof verdict: a wrong version is used more than once: wrong[0].name "noDedupe", wrong[1].name "noDedupe"']);
  assert.deepEqual(problemsOf((verdict) => (verdict.answers = [{ question: "Q1", without: null, answer: "no" }])), ["proof verdict: a proof verdict lists no answers, found 1"]);

  const evidence = (change: (verdict: any) => void): string[] => {
    const copy = structuredClone(evidenceVerdict()) as any;
    change(copy);
    const parsed = parseVerdict(JSON.stringify(copy), EVIDENCE);
    return parsed.ok ? [] : parsed.problems;
  };
  assert.deepEqual(evidence((verdict) => (verdict.answers[0].answer = "maybe")), ['evidence verdict: answers[0].answer must be one of "no", "yes", "unchecked", found "maybe"']);
  assert.deepEqual(evidence((verdict) => (verdict.answers[0].without = "")), ["evidence verdict: answers[0].without must not be empty"]);
  assert.deepEqual(evidence((verdict) => (verdict.answers[0].without = 0)), ["evidence verdict: answers[0].without must be a string, found 0"]);
  assert.deepEqual(evidence((verdict) => delete verdict.answers[0].without), ["evidence verdict: answers[0].without is missing"]);
  assert.deepEqual(evidence((verdict) => (verdict.answers[1] = { ...verdict.answers[0] })), ['evidence verdict: an answer is used more than once: answers[0] "Q1 without nothing", answers[1] "Q1 without nothing"']);
  assert.deepEqual(evidence((verdict) => (verdict.goals = [{ id: 1, status: "proven" }])), ["evidence verdict: an evidence verdict lists no goals, found 1"]);
  assert.deepEqual(evidence((verdict) => (verdict.wrong = [{ name: "x", goal: 1, proven: true }])), ["evidence verdict: an evidence verdict lists no wrong versions, found 1"]);
});

test("readVerdictFile: no file named, a file that is absent, a file that is not a regular text file", () => {
  assert.deepEqual(readVerdictFile(undefined, PROOF), { kind: "not-given" });
  withTempDir((dir) => {
    assert.deepEqual(readVerdictFile(join(dir, "absent.json"), PROOF), { kind: "missing" });

    const good = join(dir, "proof.json");
    writeFileSync(good, stableStringify(proofVerdict()));
    assert.deepEqual(readVerdictFile(good, PROOF), { kind: "verdict", verdict: proofVerdict() });

    mkdirSync(join(dir, "folder.json"));
    assert.deepEqual(readVerdictFile(join(dir, "folder.json"), PROOF), { kind: "unusable", problems: ["proof verdict is not a regular file"] });
    symlinkSync(good, join(dir, "link.json"));
    assert.deepEqual(readVerdictFile(join(dir, "link.json"), PROOF), { kind: "unusable", problems: ["proof verdict is a symlink"] });
    writeFileSync(join(dir, "binary.json"), Buffer.from([0x7b, 0xff, 0x7d]));
    assert.deepEqual(readVerdictFile(join(dir, "binary.json"), PROOF), { kind: "unusable", problems: ["proof verdict is not valid UTF-8"] });

    // No problem line names the place the file was read from.
    const bad = join(dir, "bad.json");
    writeFileSync(bad, "{}");
    const read = readVerdictFile(bad, PROOF);
    assert.equal(read.kind, "unusable");
    if (read.kind === "unusable") assertClearLines(read.problems, dir);
  });
});
