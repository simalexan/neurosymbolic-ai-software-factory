// Which characters of a document are quoted or code-formatted, and where its blocks are.
//
// A document has to be able to state the claims rule, so text inside quotation marks or code
// formatting is exempt from it. This module decides what counts as "inside", and it decides it
// narrowly: every doubt is settled by leaving the text visible to the rules.
//
// Exempt:
// - a fenced code block: a line of three or more backticks or tildes, up to a closing line of at
//   least as many. A fence that is never closed exempts nothing and is reported.
// - a code span: a run of n backticks up to the next run of exactly n, inside one block.
// - straight double quotation marks: an opening mark is followed by a character that is not white
//   space and is not preceded by a letter or a digit; a closing mark is preceded by a character
//   that is not white space and is not followed by a letter or a digit; both inside one block.
// - curly double quotation marks, opening then closing, inside one block.
//
// Not exempt, on purpose: single quotation marks (an apostrophe looks the same), a blockquote
// (its `>` markers are read as white space), an indented code block (it looks like a list
// continuation), HTML, and any quoting that would have to cross a blank line or a list item.

/** Stands in for an exempt character. Not white space, not a letter, not sentence punctuation. */
const HIDDEN = "#";

/** `cells` is true for a table row: there each cell is a sentence of its own. */
export type Block = { readonly start: number; readonly end: number; readonly cells: boolean };

export type Marked = {
  /** The document with every exempt character replaced. The phrase rules read this. */
  readonly prose: string;
  /**
   * `prose`, except that a full stop, question mark or exclamation mark directly before a closing
   * quotation mark is kept, with the mark. A sentence can end inside a quotation; the words that
   * were quoted still cannot count for or against it.
   */
  readonly forSentences: string;
  /** Paragraphs, list items, headings and table rows, in order. Quoting and sentences never cross one. */
  readonly blocks: readonly Block[];
  /** The offset of each code fence that is never closed. */
  readonly unclosedFences: readonly number[];
};

type Line = { readonly start: number; readonly end: number };

const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const BLANK = /^\s*$/;
// A rule (`---`, `* * *`) or the underline of a heading (`===`, `---`): it separates, and holds no words.
const RULE_LINE = /^[ \t]*(?:([-*_])(?:[ \t]*\1){2,}|=+|-+)[ \t]*$/;
const HEADING = /^[ \t]*#{1,6}(?:[ \t]|$)/;
const TABLE_ROW = /^[ \t]*\|/;
const LIST_ITEM = /^[ \t]*(?:[-*+]|[0-9]{1,9}[.)])(?:[ \t]|$)/;
const QUOTE_MARKERS = /^[ \t]*(?:>[ \t]?)+/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const WHITE_SPACE = /\s/;

const STRAIGHT = '"';
const CURLY_OPEN = "“";
const CURLY_CLOSE = "”";
const SENTENCE_END = ".!?";

function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (;;) {
    const newline = text.indexOf("\n", start);
    const stop = newline === -1 ? text.length : newline;
    // A carriage return before the line end belongs to the line end, so a blank line stays blank.
    lines.push({ start, end: stop > start && text.charCodeAt(stop - 1) === 13 ? stop - 1 : stop });
    if (newline === -1) return lines;
    start = newline + 1;
  }
}

/** The text with the `>` markers of blockquotes turned into spaces, so a quoted paragraph is read like any other. */
function withoutQuoteMarkers(text: string, lines: readonly Line[]): string {
  let out = "";
  let copied = 0;
  for (const line of lines) {
    const markers = QUOTE_MARKERS.exec(text.slice(line.start, line.end));
    if (markers === null) continue;
    out += text.slice(copied, line.start) + " ".repeat(markers[0].length);
    copied = line.start + markers[0].length;
  }
  return out + text.slice(copied);
}

/** For each line, whether it belongs to a closed fenced code block. Also the offsets of fences left open. */
function fencedLines(work: string, lines: readonly Line[]): { fenced: boolean[]; unclosed: number[] } {
  const fenced: boolean[] = lines.map(() => false);
  let open: { mark: string; length: number; line: number; offset: number } | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    const text = work.slice(line.start, line.end);
    if (open === null) {
      const match = FENCE_OPEN.exec(text);
      const run = match?.[1] ?? "";
      // After a backtick fence the rest of the line may hold no backtick: otherwise it is a code span.
      if (match === null || (run.startsWith("`") && (match[2] ?? "").includes("`"))) continue;
      open = { mark: run.charAt(0), length: run.length, line: index, offset: line.start + text.indexOf(run) };
      continue;
    }
    const mark = open.mark;
    const trimmed = text.trim();
    if (trimmed.length < open.length || ![...trimmed].every((char) => char === mark)) continue;
    for (let i = open.line; i <= index; i += 1) fenced[i] = true;
    open = null;
  }
  // Only the last opener can be left without a closer: every earlier one took the next fence line.
  return { fenced, unclosed: open === null ? [] : [open.offset] };
}

function blocksOf(work: string, lines: readonly Line[], fenced: readonly boolean[]): Block[] {
  const blocks: Block[] = [];
  let current: { start: number; end: number } | null = null;
  const close = (): void => {
    if (current !== null) blocks.push({ ...current, cells: false });
    current = null;
  };
  lines.forEach((line, index) => {
    const text = work.slice(line.start, line.end);
    if (fenced[index] === true || BLANK.test(text) || RULE_LINE.test(text)) {
      close();
    } else if (HEADING.test(text) || TABLE_ROW.test(text)) {
      close();
      blocks.push({ start: line.start, end: line.end, cells: TABLE_ROW.test(text) });
    } else if (LIST_ITEM.test(text) || current === null) {
      close();
      current = { start: line.start, end: line.end };
    } else {
      current.end = line.end;
    }
  });
  close();
  return blocks;
}

function isLetterOrDigit(char: string | undefined): boolean {
  return char !== undefined && LETTER_OR_DIGIT.test(char);
}

function isSpace(char: string | undefined): boolean {
  return char !== undefined && WHITE_SPACE.test(char);
}

/**
 * Marks what is exempt in `text`. Offsets in the result are offsets in `text`: every replacement
 * keeps the length, so a finding can be reported at the line and column of the original.
 */
export function markExempt(text: string): Marked {
  const lines = linesOf(text);
  const work = withoutQuoteMarkers(text, lines);
  const { fenced, unclosed } = fencedLines(work, lines);
  const blocks = blocksOf(work, lines, fenced);

  const hidden = new Uint8Array(text.length);
  const kept = new Uint8Array(text.length);
  const hide = (start: number, end: number): void => {
    hidden.fill(1, start, end);
  };

  lines.forEach((line, index) => {
    if (fenced[index] === true) hide(line.start, line.end);
  });

  for (const block of blocks) {
    const inBlock = (offset: number): string | undefined => (offset >= block.start && offset < block.end ? work[offset] : undefined);
    // Once a search for a closing mark ran to the end of the block, no later search can succeed:
    // whether a mark can close depends only on its neighbours. Remembering that keeps the scan linear.
    let noStraightClose = false;
    let noCurlyClose = false;
    let i = block.start;
    while (i < block.end) {
      const char = work[i];
      if (char === "`") {
        let runEnd = i;
        while (inBlock(runEnd) === "`") runEnd += 1;
        const length = runEnd - i;
        // The closing run has exactly the same length; a longer or shorter run is part of the code.
        let close = -1;
        let j = runEnd;
        while (j < block.end) {
          if (work[j] !== "`") {
            j += 1;
            continue;
          }
          let end = j;
          while (inBlock(end) === "`") end += 1;
          if (end - j === length) {
            close = end;
            break;
          }
          j = end;
        }
        if (close !== -1) hide(i, close);
        i = close !== -1 ? close : runEnd;
      } else if (char === STRAIGHT && !noStraightClose && !isLetterOrDigit(inBlock(i - 1)) && inBlock(i + 1) !== undefined && !isSpace(inBlock(i + 1))) {
        let close = -1;
        for (let j = i + 1; j < block.end; j += 1) {
          if (work[j] === STRAIGHT && !isSpace(work[j - 1]) && !isLetterOrDigit(inBlock(j + 1))) {
            close = j;
            break;
          }
        }
        noStraightClose = close === -1;
        if (close !== -1) {
          hide(i, close + 1);
          if (SENTENCE_END.includes(work[close - 1] ?? " ")) kept.fill(1, close - 1, close + 1);
        }
        i = close !== -1 ? close + 1 : i + 1;
      } else if (char === CURLY_OPEN && !noCurlyClose) {
        const close = work.indexOf(CURLY_CLOSE, i + 1);
        const found = close !== -1 && close < block.end;
        noCurlyClose = !found;
        if (found) {
          hide(i, close + 1);
          if (SENTENCE_END.includes(work[close - 1] ?? " ")) kept.fill(1, close - 1, close + 1);
        }
        i = found ? close + 1 : i + 1;
      } else {
        i += 1;
      }
    }
  }

  let prose = "";
  let forSentences = "";
  for (let i = 0; i < work.length; i += 1) {
    const char = work[i] ?? "";
    prose += hidden[i] === 1 ? HIDDEN : char;
    forSentences += hidden[i] === 1 && kept[i] !== 1 ? HIDDEN : char;
  }
  return { prose, forSentences, blocks, unclosedFences: unclosed };
}
