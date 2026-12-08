// A generated REPORT.md always passes the claims check, whatever the component's files and the
// verdict files hold. The report writes every string that came from a file as a code span; these
// tests put hostile strings into every such place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkClaims } from "../../src/claims/check-claims.ts";
import { code, visible } from "../../src/report/markdown.ts";
import { claimsProblems, renderReport } from "../../src/report/render-report.ts";
import type { ReportInput } from "../../src/report/report-input.ts";
import type { SpecLine } from "../../src/spec/parse-spec.ts";
import { evidenceVerdict, failing, GENUINE, GREEN_ANSWERS, inputOf, MODEL, passingChecks, proofVerdict, type Scenario } from "./helpers.ts";

const BACKTICK = "`";

/** Strings a person, an agent or a gate could put into a file, each built to get out of a code span or to trip the check. */
const HOSTILE: readonly string[] = [
  "Delivery is guaranteed.",
  "This is a verified system",
  `guaranteed ${BACKTICK} and a verified system`,
  `${BACKTICK}${BACKTICK} guaranteed ${BACKTICK}${BACKTICK}${BACKTICK} verified system ${BACKTICK}`,
  `${BACKTICK}guaranteed${BACKTICK}`,
  `guaranteed${BACKTICK}`,
  `${BACKTICK}${BACKTICK}${BACKTICK}`,
  ' guaranteed " verified system',
  '" guaranteed',
  "guaranteed | verified system |",
  "*guaranteed* _verified_ **system**",
  "# guaranteed",
  "- guaranteed",
  "> a verified system",
  "</code> guaranteed <b>",
  "guaranteed \\",
  "verified",
  "system",
];

function lines(sentences: readonly string[], entries: readonly SpecLine[]): SpecLine[] {
  return entries.map((entry, index) => ({ ...entry, sentence: sentences[index % sentences.length] ?? "" }));
}

/**
 * `input` with `text` in every place a string from a file reaches the report. With `staleFiles`
 * the text is also a problem of the goal files, which makes both verdicts stale; without it the
 * proof verdict is red at a check whose id and detail are the text, and its lines are shown.
 */
function poisoned(input: ReportInput, text: string, staleFiles: boolean): ReportInput {
  assert.ok(input.spec.ok && input.wrong.ok && input.model.ok && input.model.value !== null && input.contracts !== null);
  assert.ok(input.proof.kind === "verdict" && input.evidence.kind === "verdict");
  const spec = input.spec.value;
  return {
    ...input,
    spec: { ok: true, value: { ...spec, goals: lines([text], spec.goals), assumptions: lines([text], spec.assumptions), bounds: [{ number: null, sentence: text, line: 3, declaration: "Spec.limit" }] } },
    sentenceProblems: staleFiles ? [text] : [],
    wrong: { ok: true, value: { wrong: input.wrong.value.wrong.map((entry) => ({ ...entry, mistake: text })) } },
    model: {
      ok: true,
      value: {
        ...input.model.value,
        bounds: [text],
        switches: input.model.value.switches.map((entry) => ({ ...entry, sentence: text })),
        questions: input.model.value.questions.map((entry) => ({ ...entry, sentence: text })),
      },
    },
    contracts: { ...input.contracts, assumptions: input.contracts.assumptions.map((entry) => ({ ...entry, sentence: text })), problems: [text] },
    proof: {
      kind: "verdict",
      verdict: { ...input.proof.verdict, verdict: "red", lean: text, checks: [...input.proof.verdict.checks.map((check) => ({ ...check, detail: text })), { id: text, ok: false, detail: text }] },
    },
    // An answer to a question the model does not ask: the verdict is stale, and the question's name is quoted in the reason.
    evidence: { kind: "verdict", verdict: { ...input.evidence.verdict, lean: text, answers: [...input.evidence.verdict.answers, { question: text, without: text, answer: "no" }] } },
  };
}

const FULL: Scenario = { model: MODEL, evidence: evidenceVerdict(), files: { "connect/contracts/genuine.test.ts": `// Assumption: ${GENUINE}\n` } };

test("the report of every fixture scenario passes the claims check", () => {
  const red = proofVerdict({ verdict: "red", checks: failing(passingChecks("proof"), { goals: "1 of 2 goals proven" }), goals: [{ id: 1, status: "proven" }, { id: 2, status: "false as written" }] });
  const unchecked = evidenceVerdict({ verdict: "red", checks: failing(passingChecks("evidence"), { answers: "one unchecked" }), answers: GREEN_ANSWERS.map((entry, index) => (index === 0 ? { ...entry, answer: "unchecked" as const } : entry)) });
  const scenarios: Scenario[] = [
    {},
    FULL,
    { proof: red },
    { proof: "absent" },
    { proof: "not a verdict" },
    { proof: proofVerdict({ checks: [] }) },
    { proof: proofVerdict({ goals: [{ id: 1, status: "proven" }] }) },
    { model: MODEL },
    { model: MODEL, evidence: unchecked },
    { model: MODEL, evidence: "absent" },
    { files: { "factory.json": "{}", "Spec.lean": "", "model.json": "[]", "wrong.json": "{" } },
    { wrong: null },
  ];
  for (const scenario of scenarios) {
    const { text } = renderReport(inputOf(scenario));
    assert.deepEqual(claimsProblems(text), []);
    // The report states the rule about itself in the factory's own words.
    assert.equal(text.includes("Proven means the Lean version"), true);
  }
});

test("hostile strings in every file-borne place: the report still passes, and shows each string exactly", () => {
  const base = inputOf(FULL);
  for (const text of HOSTILE) {
    for (const staleFiles of [false, true]) {
      // Each string trips the check when it is written as plain text, or is one half of a phrase that would.
      const report = renderReport(poisoned(base, text, staleFiles)).text;
      assert.deepEqual(claimsProblems(report), [], `${JSON.stringify(text)}\n${report}`);
      assert.equal(report.includes(code(text)), true, JSON.stringify(text));
      // The places only one of the two variants reaches.
      if (!staleFiles) assert.equal(report.includes(`  - FAIL ${code(text)}: ${code(text)}`), true, report);
      if (!staleFiles) assert.equal(report.includes(`the proof gate is red at its check ${code(text)}`), true, report);
      if (staleFiles) assert.equal(report.includes("so the verdict was computed from other files"), true, report);
    }
  }
});

test("the planted wrong version: the same strings as plain text do fail, so the check above can fail", () => {
  for (const text of HOSTILE.slice(0, 3)) {
    assert.notDeepEqual(checkClaims(`- Goal 1: **proven**. ${text}`), [], text);
  }
  // A report written without code spans is refused by the same function the bin calls.
  const report = renderReport(poisoned(inputOf(FULL), "Delivery is guaranteed.", false)).text;
  const unquoted = report.replaceAll(code("Delivery is guaranteed."), "Delivery is guaranteed.");
  const problems = claimsProblems(unquoted);
  assert.equal(problems.length > 10, true);
  assert.match(problems[0] ?? "", /^REPORT\.md:[0-9]+:[0-9]+: guaranteed: /);
});

test("two halves of a phrase in neighbouring places never join into the phrase", () => {
  const base = inputOf(FULL);
  assert.ok(base.spec.ok);
  const spec = base.spec.value;
  const input: ReportInput = { ...base, spec: { ok: true, value: { ...spec, goals: lines(["this is verified", "system and guaranteed"], spec.goals) } } };
  assert.deepEqual(claimsProblems(renderReport(input).text), []);
});

test("code: a span that shows any string exactly and cannot be left from inside", () => {
  assert.equal(code("plain"), "`plain`");
  assert.equal(code(`a${BACKTICK}b`), "``a`b``");
  assert.equal(code(`${BACKTICK}a`), "`` `a ``");
  assert.equal(code(`a${BACKTICK}${BACKTICK}`), "``` a`` ```");
  assert.equal(code(" a "), "`  a  `");
  assert.equal(code(" a"), "` a`");
  assert.equal(code(""), "(empty)");
  // Nothing that breaks a line gets into a span.
  assert.equal(code("a\nb\tc"), "`a\\u{a}b\\u{9}c`");
  assert.equal(visible(`a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x7f)}`), "a\\u{2028}b\\u{7f}");
  assert.equal(visible("∀ r ∈ rows, ¬ bad r"), "∀ r ∈ rows, ¬ bad r");
  // Every character control-chars.ts lists as hiding or reordering text, and every C1 control.
  for (const point of [0x00ad, 0x200b, 0x202a, 0x202e, 0x2060, 0x2064, 0x2066, 0x2069, 0xfeff, 0x80, 0x85, 0x9b, 0x9f]) {
    assert.equal(visible(`a${String.fromCodePoint(point)}b`), `a\\u{${point.toString(16)}}b`, point.toString(16));
  }
  // The joiners and direction marks that Persian, Arabic and Hebrew sentences need are shown as they are.
  for (const point of [0x200c, 0x200d, 0x200e, 0x200f]) assert.equal(visible(`a${String.fromCodePoint(point)}b`), `a${String.fromCodePoint(point)}b`);
  // Whatever goes in, the claims check sees one code span and no prose.
  for (const text of [...HOSTILE, "a\nverified\nsystem", "guaranteed\r\n"]) {
    assert.deepEqual(checkClaims(`Before ${code(text)} after.`), [], JSON.stringify(text));
    assert.equal(code(text).includes("\n"), false);
  }
});
