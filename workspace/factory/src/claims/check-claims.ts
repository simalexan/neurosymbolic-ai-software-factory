// The claims check: two phrases a document of this factory may not use as its own words.
//
// CLAIM. If `checkClaims` returns no finding for a text, then outside quotation marks and code
// formatting (as exempt.ts defines them) the text does not hold the words "verified system", and
// every "guaranteed" stands in a sentence that also holds the words "in the model".
//
// The words are matched whole, in any letter case, with any white space or one line break between
// them, with Markdown emphasis marks around them, and for "verified system" also with a hyphen
// between the two words and with a plural s.
//
// WHAT IT IS NOT. It reads spelling, not meaning. It does not see a paraphrase ("fully proven
// system", "it guarantees"), another language, a picture, an HTML entity or comment, or a word
// broken by markup or by an invisible character. It keeps an honest writer from two known
// overstatements; it does not make a document true.
import { markExempt, type Block } from "./exempt.ts";

export type ClaimRule = "verified-system" | "guaranteed" | "unclosed-code-fence";

/** `line` and `column` start at 1. A column counts UTF-16 code units, as most editors do. */
export type ClaimFinding = { rule: ClaimRule; line: number; column: number; message: string };

const VERIFIED_SYSTEM = /(?<![\p{L}\p{N}])verified[*_]*[\s-]+[*_]*systems?(?![\p{L}\p{N}])/giu;
const GUARANTEED = /(?<![\p{L}\p{N}])guaranteed(?![\p{L}\p{N}])/giu;
const IN_THE_MODEL = /(?<![\p{L}\p{N}])in[*_]*\s+[*_]*the[*_]*\s+[*_]*model(?![\p{L}\p{N}])/iu;

const SENTENCE_END = ".!?";
/** What may stand between the end of a sentence and the white space after it. */
const CLOSERS = "\"”’')]*_";

export const MESSAGES: Readonly<Record<ClaimRule, string>> = {
  "verified-system": 'never claim a "verified system"; say what was checked: "holds in the model", "checked by Lean"',
  guaranteed: '"guaranteed" stands on its own here; a sentence may use it only when it also says "in the model"',
  "unclosed-code-fence": "this code fence is never closed, so nothing after it is exempt; close the fence",
};

/**
 * The sentences of one block as [start, end) offsets. A sentence ends after a full stop, question
 * mark or exclamation mark that is followed by white space or by the end of the block (closing
 * quotation marks, brackets and emphasis marks may stand in between). "4.36.0" ends nothing; an
 * abbreviation such as "e.g." does, which only makes the rule stricter. In a table row each cell
 * is a sentence of its own.
 */
export function sentencesOf(forSentences: string, block: Block): [number, number][] {
  const sentences: [number, number][] = [];
  let start = block.start;
  let i = block.start;
  while (i < block.end) {
    if (block.cells && forSentences[i] === "|") {
      sentences.push([start, i + 1]);
      start = i + 1;
    }
    if (!SENTENCE_END.includes(forSentences[i] ?? " ")) {
      i += 1;
      continue;
    }
    let after = i + 1;
    while (after < block.end && SENTENCE_END.includes(forSentences[after] ?? " ")) after += 1;
    while (after < block.end && CLOSERS.includes(forSentences[after] ?? " ")) after += 1;
    if (after === block.end || /\s/.test(forSentences[after] ?? "")) {
      sentences.push([start, after]);
      start = after;
    }
    i = after;
  }
  if (start < block.end) sentences.push([start, block.end]);
  return sentences;
}

/** Every finding in `text`, in the order they stand in it. An empty list is a pass. */
export function checkClaims(text: string): ClaimFinding[] {
  const marked = markExempt(text);
  const found: { rule: ClaimRule; offset: number }[] = [];

  for (const offset of marked.unclosedFences) found.push({ rule: "unclosed-code-fence", offset });

  for (const block of marked.blocks) {
    const prose = marked.prose.slice(block.start, block.end);
    for (const match of prose.matchAll(VERIFIED_SYSTEM)) found.push({ rule: "verified-system", offset: block.start + match.index });

    const sentences = sentencesOf(marked.forSentences, block);
    for (const match of prose.matchAll(GUARANTEED)) {
      const offset = block.start + match.index;
      const sentence = sentences.find(([start, end]) => offset >= start && offset < end);
      // A match outside every sentence cannot happen; if it ever does, it is reported, not waved through.
      const allowed = sentence !== undefined && IN_THE_MODEL.test(marked.prose.slice(sentence[0], sentence[1]));
      if (!allowed) found.push({ rule: "guaranteed", offset });
    }
  }

  found.sort((a, b) => a.offset - b.offset || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0));

  const lineStarts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  return found.map(({ rule, offset }) => {
    let line = 0;
    while (line + 1 < lineStarts.length && (lineStarts[line + 1] ?? 0) <= offset) line += 1;
    return { rule, line: line + 1, column: offset - (lineStarts[line] ?? 0) + 1, message: MESSAGES[rule] };
  });
}

/** One line per finding: `<file>:<line>:<column>: <rule>: <message>`. */
export function formatFinding(file: string, finding: ClaimFinding): string {
  return `${file}:${finding.line}:${finding.column}: ${finding.rule}: ${finding.message}`;
}
