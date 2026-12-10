// Two helpers for text that comes from a file and ends up in a sentence or a problem line.
// Both work on character codes. A regular expression holding the line and paragraph separators
// cannot be typed safely: an editor may turn the escapes into the characters themselves, and those
// end a line of source.

/**
 * [first, last] ranges of characters that take no space on screen or change the order text is
 * shown in. The zero-width joiners and the left-to-right and right-to-left marks are left out on
 * purpose: Persian, Arabic, Hebrew and Indic scripts need them in ordinary sentences.
 */
const INVISIBLE: readonly (readonly [number, number])[] = [
  [0x00ad, 0x00ad], // soft hyphen
  [0x200b, 0x200b], // zero-width space
  [0x2028, 0x202e], // line and paragraph separators, bidirectional embeddings and overrides
  [0x2060, 0x2064], // word joiner and invisible operators
  [0x2066, 0x2069], // bidirectional isolates
  [0xfeff, 0xfeff], // byte-order mark
];

/** True for a character of the list above: it takes no space on screen or changes the order text is shown in. */
export function hidesOrReorders(code: number): boolean {
  return INVISIBLE.some(([first, last]) => code >= first && code <= last);
}

/** True for a C1 control character, U+0080 to U+009F. A terminal can read one as the start of a command. */
export function isC1Control(code: number): boolean {
  return code >= 0x80 && code <= 0x9f;
}

/**
 * True when `text` holds a C0 control character (tab and newline included), DEL, or one of the
 * invisible formatting characters above. A sentence a person approves must be what they saw:
 * one line, with nothing in it that hides or reorders characters.
 */
export function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
    if (hidesOrReorders(code)) return true;
  }
  return false;
}

/** `text` with everything outside printable ASCII written as \u{hex}, so a problem line is one line that shows what it holds. */
export function printable(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    out += code >= 0x20 && code <= 0x7e ? char : `\\u{${code.toString(16)}}`;
  }
  return out;
}
