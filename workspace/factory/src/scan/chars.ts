// Character classes of Lean 4.36.0's lexer, copied from Init/Meta/Defs.lean and Init/Data/Char/Basic.lean.
// They take code points. JavaScript's own classes (\s, \w, \p{L}) are wider or narrower than Lean's,
// and one character of difference is enough to hide code from the scan.

/** `Char.isWhitespace`: these four and nothing else. A no-break space is not whitespace to Lean. */
export function isWhitespace(c: number): boolean {
  return c === 0x20 || c === 0x09 || c === 0x0d || c === 0x0a;
}

export function isDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39;
}

export function isHexDigit(c: number): boolean {
  return isDigit(c) || (c >= 0x61 && c <= 0x66) || (c >= 0x41 && c <= 0x46);
}

function isAsciiLetter(c: number): boolean {
  return (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a);
}

export function isLetterLike(c: number): boolean {
  return (
    (c >= 0x3b1 && c <= 0x3c9 && c !== 0x3bb) || // lower Greek, but lambda
    (c >= 0x391 && c <= 0x3a9 && c !== 0x3a0 && c !== 0x3a3) || // upper Greek, but Pi and Sigma
    (c >= 0x3ca && c <= 0x3fb) || // Coptic letters
    (c >= 0x1f00 && c <= 0x1ffe) || // polytonic Greek
    (c >= 0x2100 && c <= 0x214f) || // letter-like block
    (c >= 0x1d49c && c <= 0x1d59f) || // script, double-struck, Fraktur
    (c >= 0x00c0 && c <= 0x00ff && c !== 0x00d7 && c !== 0x00f7) || // Latin-1 letters, but × and ÷
    (c >= 0x0100 && c <= 0x017f) // Latin Extended-A
  );
}

export function isSubScriptAlnum(c: number): boolean {
  return (c >= 0x2080 && c <= 0x2089) || (c >= 0x2090 && c <= 0x209c) || (c >= 0x1d62 && c <= 0x1d6a) || c === 0x2c7c;
}

export function isIdFirst(c: number): boolean {
  return isAsciiLetter(c) || c === 0x5f || isLetterLike(c);
}

/** The prime, `!` and `?` continue an identifier: `h'`, `sorry'` and `apply?` are single names. */
export function isIdRest(c: number): boolean {
  return isAsciiLetter(c) || isDigit(c) || c === 0x5f || c === 0x27 || c === 0x21 || c === 0x3f || isLetterLike(c) || isSubScriptAlnum(c);
}

export const ID_BEGIN_ESCAPE = 0xab; // «
