// Looks at the text a reader is about to be given and reports every place where the person's
// wording survived. It checks the output, not the way the output was made: a comment the lexer
// misread, a sentence in a string literal and a sentence spelled as a name are all found the same
// way, so the promise does not rest on the lexer being right.
//
// CLAIM. If `findLeaks(text, wordings)` is empty then
//   - `text` holds none of the four keywords (`Goal N:`, `Sub-goal N:`, `Assumption:`, `Bound:`);
//   - no sentence of `wordings` is a substring of `text`;
//   - no sentence of `wordings` with at least MIN_FOLDED_LENGTH letters and digits occurs in
//     `text` when case, spacing and every other character are ignored on both sides.
//
// WHAT IT LEAVES OUT. A paraphrase, a part of a sentence, and a name that carries the meaning
// (`paidOnce`) all pass. Names are the Lean; the reader is told not to take a meaning from them.

export type Wording = {
  /** Where the sentence was read, for the refusal: "goals.md line 2". */
  readonly source: string;
  readonly sentence: string;
};

export type Leak = {
  /** The 1-based line of `text` where the leak starts. */
  readonly line: number;
  readonly kind: "keyword" | "sentence";
  /** The wording's source for a sentence; the keyword as found for a keyword. */
  readonly source: string;
};

/** The same four forms the Spec parser treats as keywords. */
const KEYWORD = /\b(?:Goal [0-9]+|Sub-goal [0-9]+|Assumption|Bound):/g;

/**
 * Below this many letters and digits a folded match proves little: "norepeats" is a name an
 * honest writer picks. Such a sentence is still found when it survives word for word.
 */
export const MIN_FOLDED_LENGTH = 20;

const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;

/** `text` reduced to its letters and digits in lower case, and for each kept character its offset in `text`. */
function fold(text: string): { folded: string; origin: number[] } {
  const kept: string[] = [];
  const origin: number[] = [];
  let offset = 0;
  for (const char of text) {
    for (const lower of char.toLowerCase()) {
      if (LETTER_OR_DIGIT.test(lower)) {
        kept.push(lower);
        origin.push(offset);
      }
    }
    offset += char.length;
  }
  return { folded: kept.join(""), origin };
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 0x0a) starts.push(i + 1);
  return starts;
}

function lineOf(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((starts[middle] ?? 0) <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** Every keyword and every sentence of `wordings` that `text` still holds, sorted by line, then kind, then source. */
export function findLeaks(text: string, wordings: readonly Wording[]): Leak[] {
  const starts = lineStarts(text);
  const leaks: Leak[] = [];
  const seen = new Set<string>();
  const add = (offset: number, kind: Leak["kind"], source: string): void => {
    const leak: Leak = { line: lineOf(starts, offset), kind, source };
    const key = `${leak.line}\n${kind}\n${source}`;
    if (!seen.has(key)) {
      seen.add(key);
      leaks.push(leak);
    }
  };

  for (const match of text.matchAll(KEYWORD)) add(match.index, "keyword", match[0]);

  const whole = fold(text);
  for (const { source, sentence } of wordings) {
    if (sentence === "") continue;
    for (let at = text.indexOf(sentence); at >= 0; at = text.indexOf(sentence, at + 1)) add(at, "sentence", source);
    const { folded } = fold(sentence);
    if (folded.length < MIN_FOLDED_LENGTH) continue;
    for (let at = whole.folded.indexOf(folded); at >= 0; at = whole.folded.indexOf(folded, at + 1)) add(whole.origin[at] ?? 0, "sentence", source);
  }

  return leaks.sort((a, b) => a.line - b.line || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || (a.source < b.source ? -1 : a.source > b.source ? 1 : 0));
}
