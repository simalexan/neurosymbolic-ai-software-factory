// Removes every comment from a Lean source: line comments, block comments, doc comments and module
// docs. The reader agent gets the result, so it never sees the person's wording.
//
// Every character of code keeps its line and its column: a comment is replaced by spaces, because
// Lean's tactic blocks depend on columns and deleting a comment could glue two tokens together.
// Whitespace that only led up to a removed comment at the end of a line is dropped.
// What it leaves in: string literals. A sentence quoted inside a string is still there.
import { lexLean } from "./lexer.ts";

const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const SPACE = 0x20;
const TAB = 0x09;

export function stripComments(source: string): string {
  const { comments } = lexLean(source);
  if (comments.length === 0) return source;

  const inComment = new Uint8Array(source.length);
  for (const comment of comments) inComment.fill(1, comment.start, comment.end);

  const out: string[] = [];
  let lineStart = 0;
  while (lineStart <= source.length) {
    const newline = source.indexOf("\n", lineStart);
    const lineEnd = newline < 0 ? source.length : newline;
    // A carriage return before the newline belongs to the line end, even inside a comment.
    const textEnd = lineEnd > lineStart && source.charCodeAt(lineEnd - 1) === CARRIAGE_RETURN ? lineEnd - 1 : lineEnd;

    let lastCode = lineStart - 1;
    let lastComment = lineStart - 1;
    for (let i = lineStart; i < textEnd; i += 1) {
      const c = source.charCodeAt(i);
      if (inComment[i] === 1) lastComment = i;
      else if (c !== SPACE && c !== TAB) lastCode = i;
    }
    // Keep the line as it is up to its last code character; after that keep it only if no comment followed.
    const keepUntil = lastComment > lastCode ? lastCode + 1 : textEnd;
    let line = "";
    for (let i = lineStart; i < keepUntil; i += 1) {
      const c = source.charCodeAt(i);
      line += inComment[i] === 1 && c !== NEWLINE && c !== CARRIAGE_RETURN ? " " : source[i];
    }
    out.push(line + source.slice(textEnd, lineEnd));
    if (newline < 0) break;
    lineStart = newline + 1;
  }
  return out.join("\n");
}
