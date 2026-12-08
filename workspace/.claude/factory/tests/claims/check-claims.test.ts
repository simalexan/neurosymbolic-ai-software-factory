// The claims rules, one form per assertion: what is allowed, what is refused, and what counts as
// quoted or code-formatted. The fixture strings stand in double quotes or backticks on purpose.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { checkClaims, formatFinding, sentencesOf } from "../../src/claims/check-claims.ts";
import { markExempt } from "../../src/claims/exempt.ts";

const FACTORY_MD = resolve(import.meta.dirname, "..", "..", "..", "..", "..", "FACTORY.md");

/** The findings of `text` as `rule@line:column`, for short assertions. */
function found(text: string): string[] {
  return checkClaims(text).map((finding) => `${finding.rule}@${finding.line}:${finding.column}`);
}

test("FACTORY.md passes as it is", () => {
  const text = readFileSync(FACTORY_MD, "utf8");
  // The file states the rule, so it holds both phrases, in quotation marks.
  assert.match(text, /"verified system"/);
  assert.match(text, /"guaranteed"/);
  assert.deepEqual(checkClaims(text), []);
});

test("allowed: the words the factory uses instead", () => {
  for (const text of ["Goal 1 holds in the model.", "Every answer was checked by Lean.", "The gate is green.", "It guarantees nothing about production.", "A guarantee holds up each answer."]) {
    assert.deepEqual(found(text), [], text);
  }
});

test('refused: "verified system", in any letter case, plural, hyphenated or emphasised', () => {
  assert.deepEqual(found("This is a verified system."), ["verified-system@1:11"]);
  assert.deepEqual(found("A Verified System"), ["verified-system@1:3"]);
  assert.deepEqual(found("VERIFIED SYSTEM"), ["verified-system@1:1"]);
  assert.deepEqual(found("two verified systems"), ["verified-system@1:5"]);
  assert.deepEqual(found("a formally-verified system"), ["verified-system@1:12"]);
  assert.deepEqual(found("a verified-system claim"), ["verified-system@1:3"]);
  assert.deepEqual(found("a **verified** system"), ["verified-system@1:5"]);
  assert.deepEqual(found("a verified _system_"), ["verified-system@1:3"]);
  assert.deepEqual(found("a verified    system"), ["verified-system@1:3"]);
});

test('not refused: words that only contain the phrase, or have other words between', () => {
  for (const text of ["an unverified system", "a verified subsystem", "verified. System tests follow.", "the system was verified", "verified by the system"]) {
    assert.deepEqual(found(text), [], text);
  }
});

test('refused: "guaranteed" on its own', () => {
  assert.deepEqual(found("Delivery is guaranteed."), ["guaranteed@1:13"]);
  assert.deepEqual(found("GUARANTEED delivery"), ["guaranteed@1:1"]);
  assert.deepEqual(found("It is **guaranteed**."), ["guaranteed@1:9"]);
  assert.deepEqual(found("It is _guaranteed_."), ["guaranteed@1:8"]);
  assert.deepEqual(found("Nothing is guaranteed"), ["guaranteed@1:12"]);
  assert.deepEqual(found("# Guaranteed delivery"), ["guaranteed@1:3"]);
  assert.deepEqual(found("| step | guaranteed |"), ["guaranteed@1:10"]);
});

test('allowed: "guaranteed" in a sentence that also says "in the model"', () => {
  for (const text of [
    "Delivery is guaranteed in the model.",
    "In the model, delivery is guaranteed.",
    "In the Model it is Guaranteed.",
    "Exactly-once is guaranteed (in the model, within its bounds).",
    "It is guaranteed in the *model*.",
    "- Fulfilment at most once is guaranteed in the model",
  ]) {
    assert.deepEqual(found(text), [], text);
  }
});

test('"in the model" in another sentence, another list item or another paragraph does not count', () => {
  assert.deepEqual(found("Delivery is guaranteed. That holds in the model."), ["guaranteed@1:13"]);
  assert.deepEqual(found("In the model it holds! Delivery is guaranteed."), ["guaranteed@1:36"]);
  assert.deepEqual(found("- delivery is guaranteed\n- in the model"), ["guaranteed@1:15"]);
  assert.deepEqual(found("Delivery is guaranteed\n\nin the model."), ["guaranteed@1:13"]);
  assert.deepEqual(found("# Guaranteed\nIt holds in the model."), ["guaranteed@1:3"]);
  assert.deepEqual(found("Delivery is guaranteed\r\n\r\nin the model."), ["guaranteed@1:13"]);
  assert.deepEqual(found("Guaranteed\n==========\nIt holds in the model."), ["guaranteed@1:1"]);
  assert.deepEqual(found("| delivery | guaranteed | in the model |"), ["guaranteed@1:14"]);
  assert.deepEqual(found("| delivery | guaranteed in the model | yes |"), []);
  assert.deepEqual(found("guaranteed within the model"), ["guaranteed@1:1"]);
  assert.deepEqual(found("guaranteed in the modelling"), ["guaranteed@1:1"]);
});

test("a sentence split over two lines is one sentence", () => {
  assert.deepEqual(found("Delivery is guaranteed\nin the model."), []);
  assert.deepEqual(found("Delivery is guaranteed in the\nmodel, and nowhere else."), []);
  assert.deepEqual(found("In the model the order is\nfulfilled once, and that is guaranteed."), []);
  // The phrase itself may break over the line end too.
  assert.deepEqual(found("This is a verified\nsystem."), ["verified-system@1:11"]);
  assert.deepEqual(found("> This is a verified\n> system."), ["verified-system@1:13"]);
  // A full stop inside a number or a file name ends nothing.
  assert.deepEqual(found("On Lean 4.36.0 it is guaranteed in the model."), []);
  // A sentence can end inside a quotation; what follows is a new sentence.
  assert.deepEqual(found('He said "it holds in the model." Delivery is guaranteed.'), ["guaranteed@1:46"]);
});

test("quoted text is exempt: straight and curly double quotation marks", () => {
  assert.deepEqual(found('Never say "verified system", and never "guaranteed" on its own.'), []);
  assert.deepEqual(found("Never say “verified system”, and never “guaranteed” on its own."), []);
  assert.deepEqual(found('The rule is: never "guaranteed\non its own".'), []);
  assert.deepEqual(found('""'), []);
});

test("quotation marks that do not quote exempt nothing", () => {
  // Single quotation marks are not quotation marks here: an apostrophe looks the same.
  assert.deepEqual(found("Never say 'verified system'."), ["verified-system@1:12"]);
  // An inch mark opens nothing.
  assert.deepEqual(found('The 5" disk is guaranteed to spin" for years.'), ["guaranteed@1:16"]);
  // A quotation that is never closed, or closed only in the next paragraph.
  assert.deepEqual(found('Never say "verified system.'), ["verified-system@1:12"]);
  assert.deepEqual(found('He said "this is\n\na verified system" twice.'), ["verified-system@3:3"]);
  // Quoted words cannot license a claim made outside the quotation.
  assert.deepEqual(found('Say "in the model"; delivery is guaranteed.'), ["guaranteed@1:33"]);
  // A blockquote is not a quotation: its text is checked.
  assert.deepEqual(found("> a verified system"), ["verified-system@1:5"]);
});

test("code formatting is exempt: code spans and fenced code blocks", () => {
  assert.deepEqual(found("The check refuses `verified system` and `guaranteed`."), []);
  assert.deepEqual(found("A span with backticks inside: `` `guaranteed` `` is still code."), []);
  // Only a run of exactly the opening length closes a span: longer runs inside it are code.
  assert.deepEqual(found("A span: `a ``b`` guaranteed` and prose."), []);
  assert.deepEqual(found("A span: ``a ` guaranteed ``` b`` and prose."), []);
  assert.deepEqual(found("A span may run over\na line end: `verified\nsystem` here."), []);
  assert.deepEqual(found("```\nverified system\nguaranteed\n```\n"), []);
  assert.deepEqual(found("~~~text\nverified system\n~~~\n"), []);
  assert.deepEqual(found("1. A step:\n\n   ```sh\n   echo guaranteed\n   ```\n"), []);
  assert.deepEqual(found("````\n```\nguaranteed\n```\n````\n"), []);
});

test("code formatting that is not closed exempts nothing", () => {
  assert.deepEqual(found("An odd ` backtick, then a verified system."), ["verified-system@1:27"]);
  assert.deepEqual(found("Two ``backticks open, one ` closes: guaranteed."), ["guaranteed@1:37"]);
  assert.deepEqual(found("A span cannot cross `a blank line\n\nguaranteed` here."), ["guaranteed@3:1"]);
  // A fence that is never closed is itself a finding, and the text after it is checked.
  assert.deepEqual(found("```\nverified system\n"), ["unclosed-code-fence@1:1", "verified-system@2:1"]);
  assert.deepEqual(found("```\nfine\n```\n\n```js\nguaranteed\n"), ["unclosed-code-fence@5:1", "guaranteed@6:1"]);
  // A shorter fence does not close a longer one.
  assert.deepEqual(found("````\nguaranteed\n```\n"), ["unclosed-code-fence@1:1", "guaranteed@2:1"]);
  // Text after the closing fence is prose again.
  assert.deepEqual(found("```\nx\n```\nguaranteed\n"), ["guaranteed@4:1"]);
});

test("every finding has a line, a column and a message, in document order", () => {
  const text = "First line.\n  This is a verified system, guaranteed.\n";
  assert.deepEqual(checkClaims(text), [
    { rule: "verified-system", line: 2, column: 13, message: 'never claim a "verified system"; say what was checked: "holds in the model", "checked by Lean"' },
    { rule: "guaranteed", line: 2, column: 30, message: '"guaranteed" stands on its own here; a sentence may use it only when it also says "in the model"' },
  ]);
  const [first] = checkClaims(text);
  assert.ok(first !== undefined);
  assert.equal(formatFinding("docs/a.md", first), 'docs/a.md:2:13: verified-system: never claim a "verified system"; say what was checked: "holds in the model", "checked by Lean"');
  // The messages state the rule, so they must pass it themselves.
  for (const finding of checkClaims(text)) assert.deepEqual(checkClaims(finding.message), [], finding.message);
  // Windows line ends change no line and no column.
  assert.deepEqual(found("First line.\r\n  This is a verified system.\r\n"), ["verified-system@2:13"]);
});

test("exempt marking keeps every offset, and sentences split where the rule says", () => {
  const text = 'Say "x." Then `y` and more. Last';
  const marked = markExempt(text);
  assert.equal(marked.prose.length, text.length);
  assert.equal(marked.prose, "Say #### Then ### and more. Last");
  assert.equal(marked.forSentences, 'Say ##." Then ### and more. Last');
  assert.deepEqual(marked.blocks, [{ start: 0, end: text.length, cells: false }]);
  const block = marked.blocks[0];
  assert.ok(block !== undefined);
  assert.deepEqual(
    sentencesOf(marked.forSentences, block).map(([start, end]) => text.slice(start, end)),
    ['Say "x."', " Then `y` and more.", " Last"],
  );
});

test("a long paragraph of marks that never close is checked in linear time, and exempts nothing", () => {
  const openers = '"a '.repeat(200_000);
  const text = `${openers}guaranteed ${"“b ".repeat(200_000)}verified system`;
  const started = process.hrtime.bigint();
  assert.deepEqual(found(text), [`guaranteed@1:${openers.length + 1}`, `verified-system@1:${openers.length + 12 + 600_000}`]);
  // Generous: the quadratic version of this scan takes minutes on this input.
  assert.equal(Number(process.hrtime.bigint() - started) / 1e9 < 20, true);
});
