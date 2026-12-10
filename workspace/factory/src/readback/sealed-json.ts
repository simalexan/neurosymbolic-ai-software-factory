// The one byte form of readback.json and approval.json: keys sorted at every level, two spaces of
// indentation, a final newline, and a `checksum` key holding the SHA-256 of the rest.
//
// What the checksum is for: an edit made by hand, or by a script that changes one word, no longer
// matches and is refused with a clear line. What it is not: a signature. Anyone who can run this
// code can compute a matching checksum. That the record says what happened rests on the tool
// being the only writer (the guard hook) and on version control, as it does for frozen.sha256.
import { sha256OfBytes } from "../frozen/hash.ts";
import { stableStringify } from "../util/stable-json.ts";

export const CHECKSUM_KEY = "checksum";

/** The SHA-256 of the canonical JSON of `value` (which has no checksum key yet). */
export function checksumOf(value: Readonly<Record<string, unknown>>): string {
  return sha256OfBytes(Buffer.from(stableStringify(value), "utf8"));
}

/** The file text for `value`: sorted keys, indented, with its checksum, ending in a newline. */
export function renderSealed(value: Readonly<Record<string, unknown>>): string {
  const sealed = { ...value, [CHECKSUM_KEY]: checksumOf(value) };
  // Parsing the canonical text gives objects whose keys are in sorted order, and JSON.stringify keeps that order.
  return `${JSON.stringify(JSON.parse(stableStringify(sealed)), null, 2)}\n`;
}
