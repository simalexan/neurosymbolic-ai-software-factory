// The Lean names the tooling accepts in a manifest: dot-separated identifiers of ASCII letters,
// digits, underscore and prime. Lean itself allows more (Unicode letters, «quoted» parts, numeric
// parts). The narrow form is on purpose: such a name is the same text in JSON, in a TOML string,
// on a command line and as a file name, and an auditor can rebuild it from the text alone.

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_']*$/;
const MAX_NAME_LENGTH = 255;

export function isLeanIdentifier(text: string): boolean {
  // A lone underscore is a hole in Lean, not a name.
  return text.length <= MAX_NAME_LENGTH && IDENTIFIER.test(text) && text !== "_";
}

export function isLeanName(text: string): boolean {
  return text.length > 0 && text.length <= MAX_NAME_LENGTH && text.split(".").every(isLeanIdentifier);
}
