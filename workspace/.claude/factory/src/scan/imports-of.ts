// The modules a Lean file imports, read from its header with the scan's own lexer, so comments,
// several imports on one line and «quoted» name parts are read the way Lean reads them.
//
// This is the source-level view for the first, cheapest layer. What a compiled module really imports
// is checked by the auditor, from the module itself.
import { lexLean } from "./lexer.ts";
import type { Token } from "./lexer.ts";

export type HeaderImport = {
  /** The module name with guillemets removed, for example `Demo.Spec`. */
  readonly module: string;
  /** The token that names the module. */
  readonly token: Token;
};

export type Header = {
  /** A leading `module` or `prelude`, and `public`, `meta` or `all` on an import: the module system's words. */
  readonly modifiers: readonly Token[];
  readonly imports: readonly HeaderImport[];
  /** The index of the first token after the header. */
  readonly end: number;
};

function isName(token: Token | undefined): token is Token {
  return token !== undefined && token.kind === "word" && !token.reserved;
}

function isWord(token: Token | undefined, text: string): token is Token {
  return token !== undefined && token.kind === "word" && token.text === text;
}

/** Lean's header grammar: [module] [prelude] ([public] [meta] import [all] name)*. */
export function readHeader(tokens: readonly Token[]): Header {
  const modifiers: Token[] = [];
  const imports: HeaderImport[] = [];
  let i = 0;
  for (const leading of ["module", "prelude"]) {
    const token = tokens[i];
    if (isWord(token, leading)) {
      modifiers.push(token);
      i += 1;
    }
  }
  for (;;) {
    let j = i;
    const before: Token[] = [];
    for (const modifier of ["public", "meta"]) {
      const token = tokens[j];
      if (isWord(token, modifier)) {
        before.push(token);
        j += 1;
      }
    }
    if (!isWord(tokens[j], "import")) break;
    j += 1;
    const all = tokens[j];
    if (isWord(all, "all") && isName(tokens[j + 1])) {
      before.push(all);
      j += 1;
    }
    const name = tokens[j];
    if (!isName(name)) {
      i = j;
      break;
    }
    modifiers.push(...before);
    imports.push({ module: name.components.join("."), token: name });
    i = j + 1;
  }
  return { modifiers, imports, end: i };
}

/** The module names of the import lines, in order. */
export function importsOf(source: string): string[] {
  return readHeader(lexLean(source).tokens).imports.map((entry) => entry.module);
}
