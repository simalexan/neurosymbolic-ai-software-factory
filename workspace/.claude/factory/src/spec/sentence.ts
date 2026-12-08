// What counts as one sentence in goals.md, world.md and a keyword line of Spec.lean.
// The same rule in all three places, because the sentences are compared character by character.
import { hasControlCharacter } from "../component/control-chars.ts";

/** Null when `sentence` is acceptable, otherwise what is wrong with it, as the tail of a problem line. */
export function sentenceProblem(sentence: string): string | null {
  if (sentence === "") return "the sentence is empty";
  if (sentence !== sentence.trim()) return "the sentence starts or ends with a space (exactly one space separates it from what is around it)";
  if (hasControlCharacter(sentence)) return "the sentence holds a tab, another control character or an invisible character";
  // Inside a Lean comment either one would end the comment early or open a nested one.
  if (sentence.includes("-/") || sentence.includes("/-")) return 'the sentence holds a Lean comment delimiter ("/-" or "-/")';
  return null;
}

/** Where two sentences first differ, for a problem line that has to stay short. */
export function firstDifference(a: string, b: string): string {
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  return `they first differ at character ${index + 1}`;
}
