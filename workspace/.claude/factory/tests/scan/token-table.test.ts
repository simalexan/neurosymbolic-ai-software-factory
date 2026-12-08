// The facts about Lean 4.36.0's parser tables that the lexer and the rules rely on, checked
// against a dump of those tables (fixtures/lean/parser-tables-4.36.0.txt). The dump is produced by
// tests/lean/scan/fixtures/Dump.lean; tests/lean/scan/ re-runs it on the pinned toolchain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compareCodeUnits, listFiles } from "../../src/util/paths.ts";
import { LEAN_TOKENS } from "../../src/scan/lean-tokens.ts";
import { AMBIGUOUS_SCOPED_TOKENS, isWordToken, lexLean } from "../../src/scan/lexer.ts";
import { ALLOWED_ATTRIBUTES, ALLOWED_KEYWORDS, BANNED_WORDS, DECLARATION_KEYWORDS, KEYWORD_RULES, TACTIC_KEYWORDS } from "../../src/scan/rules.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";

const LEAN = join(import.meta.dirname, "fixtures", "lean");
const DUMP = readFileSync(join(LEAN, "parser-tables-4.36.0.txt"), "utf8").split("\n");

function lines(prefix: string): string[] {
  return DUMP.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length));
}

const GLOBAL = lines("T ").map((json) => JSON.parse(json) as string);
const SCOPED = lines("S ").map((line) => JSON.parse(line.slice(line.indexOf('" "') + 2)) as string);
/** Names of a category's leading table: `"decide"` for an identifier-like entry, `"«@[»"` for a symbol. */
function leading(category: string): string[] {
  return lines(`L ${category} `).map((json) => (JSON.parse(json) as string).replace(/^«(.*)»$/, "$1"));
}

const WORD_TOKENS = new Set(GLOBAL.filter(isWordToken));

test("the token table in the source is the one Lean printed", () => {
  assert.equal(GLOBAL.length, 464);
  assert.deepEqual([...LEAN_TOKENS], [...GLOBAL].sort(compareCodeUnits));
});

test("no token holds whitespace, a double quote or a guillemet, and none starts with a digit or a quote", () => {
  for (const token of [...GLOBAL, ...SCOPED]) {
    assert.equal(/[\s"«»]/.test(token), false, token);
    assert.equal(/^[0-9']/.test(token), false, token);
  }
});

test("the only tokens that hold a comment opener are the two doc comment openers", () => {
  // Otherwise a `--` or `/-` in the middle of a symbol would be code to Lean and a comment to the scan.
  assert.deepEqual(
    [...GLOBAL, ...SCOPED].filter((t) => t.includes("--") || t.includes("/-") || t.includes("-/")),
    ["/-!", "/--"],
  );
});

test("braces: an interpolation hole is closed by the single token `}`", () => {
  assert.deepEqual(
    [...GLOBAL, ...SCOPED].filter((t) => t.includes("{") || t.includes("}")).sort(),
    [".{", "{", "}"],
  );
});

test("a keyword that is longer than the name inside it only adds harmless characters", () => {
  // After a dot Lean reads a raw name, elsewhere the token: `type_of%` or `type_of` then `%`.
  // Both readings must agree on where strings and comments start.
  for (const token of GLOBAL) {
    const name = /^[A-Za-z_][A-Za-z0-9_!?'.]*/.exec(token)?.[0] ?? "";
    if (name === "") continue;
    assert.equal(/["'`«\-/]/.test(token.slice(name.length)), false, token);
  }
});

test("tokens of scoped notations cannot move a string or word boundary, except the two the lexer refuses", () => {
  // A scoped token is active only while its namespace is open, which a lexer cannot know. The lexer
  // reads with the global table; that is safe when reading the scoped token piece by piece ends at
  // the same place and opens no literal.
  const scopedOnly = [...new Set(SCOPED)].filter((t) => !GLOBAL.includes(t)).sort(compareCodeUnits);
  assert.equal(scopedOnly.length, 30);
  const unsafe = scopedOnly.filter((token) => {
    const lexed = lexLean(`${token} `);
    const opensLiteral = lexed.tokens.some((t) => t.kind === "string" || t.kind === "char" || t.kind === "name");
    const last = lexed.tokens.at(-1);
    // `~m` read as `~` then the name `m`: with the notation closed, a following letter would join the name.
    const splitsWord = lexed.tokens.length > 1 && last !== undefined && last.kind === "word";
    return opensLiteral || splitsWord || lexed.comments.length > 0 || lexed.problems.some((p) => p.rule === "lexical");
  });
  assert.deepEqual(unsafe, [...AMBIGUOUS_SCOPED_TOKENS].sort(compareCodeUnits));
});

test("every keyword the rules name is a keyword of Lean", () => {
  for (const fileClass of ["written", "frozen", "generated"] as const) {
    for (const word of ALLOWED_KEYWORDS[fileClass]) assert.ok(WORD_TOKENS.has(word), `allowed in ${fileClass} but not reserved: ${word}`);
  }
  for (const word of KEYWORD_RULES.keys()) assert.ok(WORD_TOKENS.has(word), `refused by name but not reserved: ${word}`);
  for (const word of DECLARATION_KEYWORDS) assert.ok(WORD_TOKENS.has(word), word);
  // The reverse for the deny-list: a banned tactic name that Lean reserved would never reach that rule.
  for (const word of BANNED_WORDS.keys()) assert.ok(!WORD_TOKENS.has(word) || word === "sorry", word);
});

test("the generated and written allow-lists are inside the frozen one", () => {
  for (const word of ALLOWED_KEYWORDS.written) assert.ok(ALLOWED_KEYWORDS.frozen.has(word), word);
  for (const word of ALLOWED_KEYWORDS.generated) assert.ok(ALLOWED_KEYWORDS.frozen.has(word), word);
});

test("the commands a written file may start are exactly this reviewed list", () => {
  // Every word Lean accepts at the start of a command, minus what the allow-list refuses.
  const commands = leading("command").filter((token) => isWordToken(token));
  assert.equal(commands.length, 132);
  assert.deepEqual(
    commands.filter((token) => ALLOWED_KEYWORDS.written.has(token)).sort(compareCodeUnits),
    ["abbrev", "attribute", "class", "def", "deriving", "end", "example", "import", "inductive", "instance", "local", "mutual", "namespace", "nonrec", "open", "private", "protected", "scoped", "section", "set_option", "structure", "theorem"],
  );
  assert.deepEqual(
    commands.filter((token) => ALLOWED_KEYWORDS.generated.has(token)).sort(compareCodeUnits),
    ["abbrev", "def", "end", "import", "namespace", "noncomputable", "open", "set_option", "theorem"],
  );
  // Every command that starts with `#` is refused by its first character, whatever its name.
  for (const token of commands.filter((t) => t.startsWith("#"))) assert.equal(ALLOWED_KEYWORDS.frozen.has(token), false, token);
});

test("the reserved words that can start a tactic are the ones still read as keywords after a dot", () => {
  const tactics = leading("tactic").filter((token) => WORD_TOKENS.has(token));
  assert.deepEqual([...TACTIC_KEYWORDS].sort(compareCodeUnits), tactics.sort(compareCodeUnits));
});

test("a dot is a bullet in tactic, conv and grind blocks: every reserved word that can follow one is still checked", () => {
  // After a dot the rules skip the keyword allow-list, because `.partial` is a constructor. That is
  // only sound if no refused keyword can stand after a bullet. The categories with a `.` bullet:
  const bulleted = ["tactic", "conv", "grind"].filter((category) => leading(category).includes("."));
  assert.deepEqual(bulleted, ["tactic", "conv", "grind"]);
  for (const category of bulleted) {
    for (const word of leading(category).filter((token) => WORD_TOKENS.has(token))) {
      assert.ok(TACTIC_KEYWORDS.has(word) || ALLOWED_KEYWORDS.written.has(word), `${category}: ${word}`);
    }
  }
  // The identifiers refused as words are refused after a leading dot too, in all three block kinds.
  for (const category of bulleted) {
    for (const word of leading(category)) {
      if (/^(sorry|admit|stop|impossible|apply\?|native_decide|bv_decide\??|bv_check|run_tac)$/.test(word)) assert.ok(BANNED_WORDS.has(word), word);
    }
  }
});

test("the tactics that leave a hole or a native axiom are tactics of this Lean", () => {
  const tactics = new Set(leading("tactic"));
  for (const word of BANNED_WORDS.keys()) assert.ok(tactics.has(word), word);
});

test("every allowed attribute exists, and none of the dangerous ones is allowed", () => {
  const known = new Set(readFileSync(join(LEAN, "attributes-4.36.0.txt"), "utf8").split("\n").filter((l) => l !== ""));
  assert.equal(known.size, 206);
  for (const name of ALLOWED_ATTRIBUTES.written) assert.ok(known.has(name), `unknown attribute: ${name}`);
  const dangerous = ["implemented_by", "extern", "export", "csimp", "init", "builtin_init", "macro", "builtin_macro", "command_elab", "term_elab", "tactic", "command_parser", "term_parser", "app_unexpander", "computed_field", "never_extract", "unification_hint", "expose"];
  for (const name of dangerous) {
    assert.ok(known.has(name), `not an attribute of this Lean: ${name}`);
    for (const fileClass of ["written", "frozen", "generated"] as const) assert.equal(ALLOWED_ATTRIBUTES[fileClass].has(name), false, name);
  }
  assert.equal(ALLOWED_ATTRIBUTES.generated.size, 0);
});

test("the kit's Lean library adds no token of its own", (t) => {
  // The lexer's table is Lean's with Init and Std. Component files also import `Factory`: if that
  // library ever declared notation or syntax, the table would have to be dumped again with it.
  const kitLibrary = join(import.meta.dirname, "..", "..", "lean");
  if (!existsSync(join(kitLibrary, "Factory"))) {
    t.skip("the kit library is not in this tree");
    return;
  }
  const files = listFiles(kitLibrary, "", (path) => path.endsWith(".lean"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const declaresSyntax = scanLean(readFileSync(join(kitLibrary, file), "utf8"), "frozen").filter((f) => f.rule === "syntax-extension");
    assert.deepEqual(declaresSyntax, [], file);
  }
});
