// Each rule is shown a planted wrong input it must reject, beside a right one it must accept.
// The readers of the kit's own facts (the makefile's goals and variables, the file names) are
// tried here on small texts too, so that a reader that finds nothing cannot pass for a clean kit.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  binNames, brokenSpans, codeSpans, coverageProblems, fencedBlocks, fileTokens, fill, frontmatter, isRunOfLines, makeGoals, makeLines,
  misquoted, sectionOf, spansOf, stepsOf, tableRowIds, tableRows, toolLines, unfilled, unknown, words, yamlProblem,
} from "./doc-rules.ts";
import { auditLineKinds, bins, fileProblem, gateCheckIds, obligationIdForms, parseMakeGoals, parseMakeVariables } from "./kit-facts.ts";

test("frontmatter reads the keys and refuses a file without one", () => {
  const good = frontmatter("---\nname: factory-gate\ntools: Bash, Read\n---\nbody\n");
  assert.deepEqual([...(good ?? new Map()).entries()], [["name", "factory-gate"], ["tools", "Bash, Read"]]);
  assert.equal(frontmatter("# no frontmatter\n"), null);
  assert.equal(frontmatter("---\nname factory-gate\n---\n"), null);
});

test("frontmatter reads a YAML list under a bare key, and refuses an item with no key above it", () => {
  const listed = frontmatter("---\nname: factory-writer\nskills:\n  - factory-writing\n  - factory-lean\neffort: high\n---\n");
  assert.deepEqual([...(listed ?? new Map()).entries()], [["name", "factory-writer"], ["skills", "factory-writing, factory-lean"], ["effort", "high"]]);
  assert.deepEqual([...(frontmatter("---\nskills:\n---\n") ?? new Map()).entries()], [["skills", ""]]);
  assert.equal(frontmatter("---\nname: a\n  - stray\n---\n"), null);
  assert.equal(frontmatter("---\n  - stray\n---\n"), null);
});

test("a description that YAML would cut short is a problem", () => {
  assert.equal(yamlProblem("Runs one goal and relays the verdict"), null);
  assert.notEqual(yamlProblem("Runs one goal: the gate"), null);
  assert.notEqual(yamlProblem("Runs goal #1"), null);
  assert.notEqual(yamlProblem("- runs one goal"), null);
});

test("code spans come from fenced blocks and from inline code, not from prose", () => {
  const text = "Run `make test` to make the tree green.\n\n```lean\ntheorem a : True := trivial\n```\n\n```\nmake freeze COMPONENT=a\n```\n";
  assert.deepEqual(codeSpans(text), ["theorem a : True := trivial", "make freeze COMPONENT=a", "make test"]);
  assert.deepEqual(fencedBlocks(text), [{ language: "lean", lines: ["theorem a : True := trivial"] }, { language: "", lines: ["make freeze COMPONENT=a"] }]);
});

test("a make line is read with its goal and its variables, and a goal nobody has is found", () => {
  const text = 'Run `make factory-proof-gate COMPONENT=a PARANOID=1`, then `make factory-prove-gate`, then `make freeze COMPONENT=a APPROVED_BY="A B"`.\nWe make a goal false in prose.\n';
  assert.deepEqual(makeLines(text), [
    { goal: "factory-proof-gate", variables: ["COMPONENT=a", "PARANOID=1"] },
    { goal: "factory-prove-gate", variables: [] },
    { goal: "freeze", variables: ["COMPONENT=a", 'APPROVED_BY="A B"'] },
  ]);
  assert.deepEqual(unknown(makeGoals(text), ["factory-proof-gate", "freeze"]), ["factory-prove-gate"]);
  assert.deepEqual(makeGoals("`The goal to run: make factory-component-gates`"), ["factory-component-gates"]);
  assert.deepEqual(makeGoals("`make: *** [report] Error 1`"), []);
});

test("the makefile's goals are read as `make help` prints them, with what each needs", () => {
  const makefile = [
    "help: ## Show the goals",
    "\t@awk ...",
    "build: ## COMPONENT=<name>. Compile",
    "\t@$(need-component)",
    "final: ## Everything",
    "\t$(MAKE) --no-print-directory build",
    "internal-%: FORCE",
    "\t@echo no help text, so not a goal anybody is told about",
    "component := $(value COMPONENT)",
    "JOBS ?= 4",
  ].join("\n");
  assert.deepEqual(parseMakeGoals(makefile), [
    { name: "help", help: "Show the goals", needsComponent: false, recursive: false },
    { name: "build", help: "COMPONENT=<name>. Compile", needsComponent: true, recursive: false },
    { name: "final", help: "Everything", needsComponent: false, recursive: true },
  ]);
  assert.deepEqual(parseMakeVariables(makefile), ["COMPONENT", "JOBS"]);
});

test("a tool nobody has is found, with or without its folder, and a tool line is read with its arguments", () => {
  const text = "`node .claude/factory/bin/freeze.ts a --thaw --approved-by b` and `node .claude/factory/bin/frezze.ts a` and `thaw.ts a` and `node .claude/factory/bin/read-back.ts`";
  assert.deepEqual(unknown(binNames(text), ["freeze", "read-back"]), ["frezze", "thaw"]);
  assert.deepEqual(unknown(binNames("`tools/model.ts` is not a tool, `connect.ts table` is"), ["connect"]), []);
  // The last span names the tool and calls nothing: it is a mention.
  assert.deepEqual(toolLines(text), [{ bin: "freeze", args: "a --thaw --approved-by b" }, { bin: "frezze", args: "a" }]);
  assert.ok(bins().includes("gate") && bins().includes("read-back") && !bins().includes("thaw"), "the tools are read from bin/");
});

test("placeholders are filled in, what is left over is named, and a command line splits as a shell would split it", () => {
  assert.equal(fill("record <component> --goal <N> --by <who>", { component: "bell", N: "2" }), "record bell --goal 2 --by <who>");
  assert.deepEqual(unfilled("record bell --goal 2 --by <who>"), ["<who>"]);
  assert.deepEqual(words('bell --thaw --approved-by "two words" --x'), ["bell", "--thaw", "--approved-by", "two words", "--x"]);
});

test("a file name nobody knows is found, and a known one passes in each of its forms", () => {
  const tokens = fileTokens('`components/<component>/Spec.lean`, `Speck.lean`, `"frozen": ["Spec.lean", "goals.md"]`, `Certs/*.lean`, `scan.ts <file>…`');
  assert.deepEqual(tokens, ["components/<component>/Spec.lean", "Speck.lean", "Spec.lean", "goals.md", "Certs/*.lean", "scan.ts"]);
  assert.deepEqual(tokens.filter((token) => fileProblem(token) !== null), ["Speck.lean"]);
  for (const known of [
    ".claude/factory/bin/read-back.ts", "connect/contracts/<name>.test.ts", "<component>/REPORT.md", "<transient>/readback/<component>/Spec.lean",
    "<transient>/readings/<component>/goal-<N>.txt", "lakefile.lean", "lean-toolchain", ".claude/factory/src/types.ts", "kit.sha256", "FACTORY.md",
    "../../../.claude/factory/src/evidence/model.ts",
  ]) assert.equal(fileProblem(known), null, known);
  for (const stranger of [".claude/factory/bin/read-backs.ts", "notes.md", "components/<component>/Notes.lean", "<transient>/readback/<component>/goals.md", ".claude/factory/src/nothing.ts"]) {
    assert.notEqual(fileProblem(stranger), null, stranger);
  }
  assert.deepEqual(fileTokens("an edit of a `.lean` file, imports that end in `.ts`"), []);
});

test("the steps line is read, and a malformed one is refused", () => {
  assert.deepEqual(stepsOf("x\n**Steps of `FACTORY.md`: 6, 7, 8, 9.**\n"), [6, 7, 8, 9]);
  assert.deepEqual(stepsOf("**Steps of `FACTORY.md`: none.** It explains.\n"), []);
  assert.equal(stepsOf("Steps 6 to 9.\n"), null);
  assert.equal(stepsOf("**Steps of `FACTORY.md`: 6 to 9.**\n"), null);
});

test("coverage refuses a step covered twice, a step covered by nobody, and a command with no line", () => {
  const ok = new Map<string, number[] | null>([["a", [0, 1]], ["b", [2]], ["c", []]]);
  assert.deepEqual(coverageProblems(ok, 0, 2), []);
  const twice = new Map<string, number[] | null>([["a", [0, 1]], ["b", [1, 2]]]);
  assert.deepEqual(coverageProblems(twice, 0, 2), ["step 1 is covered by a and by b"]);
  const gap = new Map<string, number[] | null>([["a", [0]], ["b", [2]]]);
  assert.deepEqual(coverageProblems(gap, 0, 2), ["step 1 is covered by no command"]);
  const silent = new Map<string, number[] | null>([["a", [0, 1, 2]], ["b", null]]);
  assert.equal(coverageProblems(silent, 0, 2).length, 1);
  const beyond = new Map<string, number[] | null>([["a", [0, 1, 2, 3]]]);
  assert.deepEqual(coverageProblems(beyond, 0, 2), ["a: step 3 does not exist"]);
});

test("table rows are read in order, and a bar inside a code span does not split a cell", () => {
  const text = "| Check | Means |\n| :-- | :-- |\n| `toolchain` | x |\n| `kit`   | the line `next: the writer|person` |\n| plain | `a`, `b` |\nprose `layout`\n";
  assert.deepEqual(tableRowIds(text), ["toolchain", "kit"]);
  assert.deepEqual(tableRows(text), [["Check", "Means"], ["`toolchain`", "x"], ["`kit`", "the line `next: the writer|person`"], ["plain", "`a`, `b`"]]);
  assert.deepEqual(spansOf("`a`, and `b c`"), ["a", "b c"]);
});

test("the gate's checks and the auditor's lines are read from the kit, in order", () => {
  const proof = gateCheckIds("proof");
  const evidence = gateCheckIds("evidence");
  assert.equal(proof[0], "toolchain");
  assert.deepEqual(proof.slice(-3), ["goals", "wrong-versions", "rows"]);
  assert.deepEqual(evidence.slice(-1), ["answers"]);
  assert.deepEqual(proof.slice(0, -3), evidence.slice(0, -1), "both gates run the same checks before they conclude");
  const kinds = auditLineKinds();
  assert.deepEqual(kinds.slice(0, 3), ["request", "load", "obligation:<id>"]);
  assert.ok(kinds.includes("declared:<constant>") && kinds.includes("spec:<constant>") && kinds.includes("tables"));
  assert.ok(obligationIdForms().includes("goal:<n>") && obligationIdForms().includes("answer-no:<question>:<switch or all>"));
  assert.ok(obligationIdForms().includes("goal-refuted:<n>"));
});

test("a section ends at the next heading of its level, and a block is found only as consecutive lines", () => {
  const text = "# A\n\n## One\nfirst\n### Deeper\nsecond\n## Two\nthird\n";
  assert.equal(sectionOf(text, "## One"), "## One\nfirst\n### Deeper\nsecond");
  assert.equal(sectionOf(text, "## Three"), "");
  const source = "def a := 1\n\n  theorem b : True :=\n    trivial\n";
  assert.equal(isRunOfLines(["theorem b : True :=", "  trivial"], source), true);
  assert.equal(isRunOfLines(["def a := 1", "theorem b : True :="], source), false);
  assert.equal(isRunOfLines([], source), false);
});

test("a span that opens like a tool's line and goes on differently is found; one that agrees as far as it goes passes", () => {
  const known = ["REPORT clean", "REPORT not clean", "READ-BACK blocked (", "NOT FROZEN ", "BUILD not started: ", "VERDICT green"];
  const fine = "`REPORT clean`, `REPORT not clean`, the `REPORT` line, `READ-BACK blocked (<n>)`, `NOT FROZEN <component> (2 refusals)`, `BUILD not started: …`, `VERDICT`";
  assert.deepEqual(misquoted(fine, known), []);
  assert.deepEqual(misquoted("`REPORT ok` and `READ-BACK cleared` and `VERDICT blue` and `NOT FREEZING`", known), ["REPORT ok", "READ-BACK cleared", "VERDICT blue", "NOT FREEZING"]);
  // Not a tool's line at all: a file name, a variable, a word no listed line opens with.
  assert.deepEqual(misquoted("`REPORT.md`, `PARANOID=1`, `FACTORY_TRANSIENT_DIR`, `SUCCESS all good`", known), []);
});

test("an inline span broken over two lines is found", () => {
  assert.deepEqual(brokenSpans("fine `make test` here\n"), []);
  assert.deepEqual(brokenSpans("the words `did not end in 10\n  minutes` here\n").length, 2);
  assert.deepEqual(brokenSpans("```\na ` b\n```\n"), []);
});
