// Holds the four agent definitions, the eight commands, the skills and CLAUDE.md to the kit as it
// is built, to FACTORY.md, and to the frontmatter Claude Code documents.
//
// CLAIM. When this file passes, every make goal, make variable, tool, tool argument, file name
// and gate check that these documents name in code is one the kit has; every step of FACTORY.md
// from 0 to 15 is covered by exactly one command; the three loop-backs of its fourth paragraph are
// stated; the lines of the tools that kit-facts.ts lists are quoted as the tools print them; the
// skills an agent preloads exist and can be preloaded; every tactic of the ladder is one the
// audit fixture compiles and the scan lets through; and /spec takes its steps from the actors
// `read-back.ts status` names.
//
// WHAT IT LEAVES OUT. It reads words, not behaviour: it cannot show that an agent follows its
// definition, that Claude Code preloads a skill, or that a command run in a session does what
// its text says. Prose outside code formatting is held only to the phrases named below. The Lean
// and TOML blocks of the breaker's definition were built once by hand and are held to nothing.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { checkClaims } from "../../src/claims/check-claims.ts";
import { roleOf } from "../../src/guard/request.ts";
import { renderBundleReadme } from "../../src/readback/bundle-readme.ts";
import { RUN_READ_BACK } from "../../src/readback/direction.ts";
import { CHOICES, COMPARISONS, FINDING_MARKS } from "../../src/readback/record-file.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import { createComponent } from "../../src/scaffold/starter.ts";
import { TEMPLATE_DIR, TEMPLATES } from "../../src/scaffold/templates.ts";
import { runTool } from "../../src/util/run-tool.ts";
import { AGENTS, COMMANDS, SKILLS, agent, agents, all, body, claudeMd, command, commands, holds, namesIn, skill, skills } from "./docs.ts";
import {
  AGENT_FIELDS, AGENT_TOOLS, EFFORTS, SKILL_FIELDS, binNames, brokenSpans, codeSpans, coverageProblems, fencedBlocks, fileTokens, fill, frontmatter,
  isRunOfLines, makeGoals, makeLines, misquoted, sectionOf, spansOf, stepsOf, tableRowIds, tableRows, toolLines, unfilled, unknown, words, yamlProblem,
} from "./doc-rules.ts";
import {
  KIT, QUOTED_OUTPUT, REPO, WORKSPACE, auditLineKinds, binSource, bins, fileProblem, gateCheckIds, makefileText, obligationIdForms,
  parseMakeGoals, parseMakeVariables, verdictLines,
} from "./kit-facts.ts";

const GOALS = parseMakeGoals(makefileText());
const GOAL_NAMES = GOALS.map((goal) => goal.name);
const BINS = bins();
/** The writer's tasks: one per group of templates, and the tie to production, which has no template. */
const WRITER_TASKS = [...new Set(TEMPLATES.map((template) => template.task as string)), "connect"];

// A throw-away folder that stands for a workspace: one starter component, one plain file.
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "factory-docs-")));
after(() => rmSync(scratch, { recursive: true, force: true }));
mkdirSync(join(scratch, "components"));
createComponent(join(scratch, "components"), "sample");
mkdirSync(join(scratch, "components", "sample", "connect", "contracts"), { recursive: true });
writeFileSync(join(scratch, "note.txt"), "Goal 1\nGuarantees: nothing, this is a stand-in.\n");

/** What each placeholder of the documents stands for when a line is tried out. */
const VALUES: Readonly<Record<string, string>> = {
  component: "sample", name: "sample", N: "1", K: "1", file: join(scratch, "note.txt"), comparison: COMPARISONS[0], choice: CHOICES[0],
  mark: FINDING_MARKS[0], id: "Q1", switch: "dedupe", transient: join(scratch, "transient"),
  // The rows: a row number, an answer, and the parts of a row of the person's own.
  k: "1", "allowed|forbidden": "allowed", flags: "pressed", calls: "press", answers: "ring",
};

const CHILD_ENV = { PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"), HOME: process.env["HOME"] ?? "", LC_ALL: "C", FACTORY_TRANSIENT_DIR: join(scratch, "transient") };

type Ran = { readonly status: number; readonly stdout: string; readonly stderr: string };

function ran(command: string, args: readonly string[], cwd: string): Ran {
  const result = runTool(command, args, { cwd, timeoutMs: 60_000, env: CHILD_ENV });
  assert.equal(result.kind, "exited", `${command} ${args.join(" ")} did not end by itself`);
  return result.kind === "exited" ? { status: result.status, stdout: result.stdout, stderr: result.stderr } : { status: -1, stdout: "", stderr: "" };
}

// ---------------------------------------------------------------------------------------------
// The agents
// ---------------------------------------------------------------------------------------------

/** The skills each agent preloads. The reader preloads none and starts without CLAUDE.md: it is given the bundle and nothing else. */
const PRELOADED: Readonly<Record<string, readonly string[]>> = {
  "factory-writer": ["factory-writing", "factory-lean"],
  "factory-reader": [],
  "factory-breaker": ["factory-lean"],
  "factory-gate": [],
};

test("the agents folder holds exactly the four agents, each with documented frontmatter, its tools and the skills it preloads", () => {
  assert.deepEqual(namesIn("agents"), [...AGENTS].sort());
  for (const [name, text] of agents) {
    const keys = frontmatter(text);
    assert.ok(keys !== null, `${name}: no frontmatter`);
    assert.deepEqual([...keys.keys()].slice(0, 3), ["name", "description", "tools"], name);
    assert.deepEqual(unknown([...keys.keys()], AGENT_FIELDS), [], `${name}: a field Claude Code does not document`);
    assert.equal(keys.get("name"), name);
    assert.equal(keys.get("tools"), AGENT_TOOLS[name], `${name}: tools`);
    assert.ok(EFFORTS.includes(keys.get("effort") ?? ""), `${name}: effort`);
    assert.equal(yamlProblem(keys.get("description") ?? ""), null, `${name}: description`);
    const preloaded = (keys.get("skills") ?? "").split(", ").filter((entry) => entry !== "");
    assert.deepEqual(preloaded, PRELOADED[name], `${name}: skills`);
    // The guard binds an agent by this name: one it does not know gets the main session's rules.
    assert.equal(roleOf(name), name, `${name}: the guard does not know this role`);
  }
  assert.equal(frontmatter(agent("factory-reader"))?.get("omitClaudeMd"), "true", "the reader starts without CLAUDE.md");
});

test("each agent says what it asks, what it is given, what it answers and what it never does", () => {
  for (const [name, text] of agents) {
    body(name, text, "ONE question");
    body(name, text, "## What your prompt gives you");
    body(name, text, "## What you answer");
    body(name, text, "## What you never do");
  }
});

test("an agent that preloads a skill is also told where to read it, and every skill can be preloaded", () => {
  for (const [name, list] of Object.entries(PRELOADED)) {
    for (const entry of list) body(name, agent(name), `.claude/skills/${entry}/SKILL.md`);
  }
  assert.deepEqual(namesIn("skills"), [...SKILLS]);
  for (const [name, text] of skills) {
    const keys = frontmatter(text);
    assert.ok(keys !== null, `${name}: no frontmatter`);
    assert.deepEqual([...keys.keys()].slice(0, 2), ["name", "description"], name);
    assert.deepEqual(unknown([...keys.keys()], SKILL_FIELDS), [], `${name}: a field Claude Code does not document`);
    assert.equal(keys.get("name"), name);
    assert.equal(yamlProblem(keys.get("description") ?? ""), null, `${name}: description`);
    // Claude Code cannot preload a skill that sets disable-model-invocation; none is a slash command.
    assert.equal(keys.get("disable-model-invocation"), undefined, `${name}: it could not be preloaded`);
    assert.equal(keys.get("user-invocable"), "false", `${name}: it is reference, not a command`);
  }
});

test("the writer acts on the tools' lines and stops on what is not its own", () => {
  const text = agent("factory-writer");
  for (const part of [
    "Read the tools' lines and do what they say", "; next: the writer …", "; next: the main session …", "; next: the person …", "`VERDICT green`",
    "three real attempts", "A changed goal goes back to the person", "`backToThePerson`", "`falseAsWritten`", "`unproven`",
  ]) body("factory-writer", text, part);
});

test("the writer's know-how is in its two skills: the endings of a stuck proof, the pitfalls and the ladder", () => {
  for (const part of [
    "## A stuck proof ends one of three ways", "A counterexample", "A goal false for any code", "Factory.FalseAsWritten Spec.Handler Spec.GoalN",
    'An honest "unproven"', "word for word", "No tool copies a template",
  ]) body("factory-writing", skill("factory-writing"), part);
  for (const part of ["constants only", "Structural recursion only", "No `String` in a model state", "Never `native_decide`", "a possible counterexample may satisfy the constraints"]) {
    body("factory-lean", skill("factory-lean"), part);
  }
});

test("every tactic of the ladder is one the audit fixture compiles, and the scan lets it through", () => {
  const ladder = sectionOf(skill("factory-lean"), "## A tactic ladder");
  const tactics = tableRows(ladder).map((cells) => spansOf(cells[0] ?? "")[0] ?? "").filter((tactic) => tactic !== "");
  assert.deepEqual(tactics, ["decide", "decide +kernel", "omega", "grind", "simp +arith", "decide_cbv", "fun_induction f x"]);
  const fixtures = join(KIT, "tests", "lean", "audit", "fixtures", "honest-range");
  body("factory-lean", ladder, ".claude/factory/tests/lean/audit/fixtures/honest-range/");
  const sources = ["Tactics.lean", "ProofStyles.lean", "Recursion.lean"].map((file) => readFileSync(join(fixtures, file), "utf8")).join("\n");
  for (const tactic of tactics) {
    const word = tactic.replace(/ f x$/, "");
    assert.match(sources, new RegExp(`by ${word.replace("+", "\\+")}(?![A-Za-z_+])|<;> ${word}|^\\s*${word} `, "m"), `${tactic}: not in the fixture`);
    const file = `set_option autoImplicit false\ntheorem t (n : Nat) : n = n := by\n  ${word.replace(/^fun_induction$/, "fun_induction id n")}\n`;
    assert.deepEqual(scanLean(file, "written").map((finding) => finding.rule), [], `${tactic}: the scan refuses it`);
  }
  // A tactic the gate refuses is never on the ladder, and the scan names it.
  assert.notDeepEqual(scanLean("set_option autoImplicit false\ntheorem t : 1 = 1 := by native_decide\n", "written"), []);
});

test("the writer's tasks and the files of each are those of the templates", () => {
  const isTask = (cells: readonly string[]): boolean => WRITER_TASKS.includes(spansOf(cells[0] ?? "")[0] ?? "");
  const mayWrite = tableRows(agent("factory-writer")).filter((cells) => cells.length === 3 && isTask(cells));
  const templated = tableRows(skill("factory-writing")).filter((cells) => cells.length === 2 && isTask(cells));
  assert.deepEqual(mayWrite.map((cells) => spansOf(cells[0] ?? "")[0]), WRITER_TASKS, "the tasks, in the order they are carried out");
  for (const task of WRITER_TASKS) {
    const templates = TEMPLATES.filter((template) => template.task === task).map((template) => template.path);
    const row = mayWrite.find((cells) => spansOf(cells[0] ?? "")[0] === task);
    // The agent's table says what the task may write: every file that has a template for it.
    assert.deepEqual(templates.filter((path) => !spansOf(row?.[1] ?? "").includes(path)), [], `${task}: files the task may write`);
    const listed = templated.find((cells) => spansOf(cells[0] ?? "")[0] === task);
    if (templates.length === 0) assert.equal(listed, undefined, `${task}: it has no template`);
    else assert.deepEqual(spansOf(listed?.[1] ?? ""), templates, `${task}: its templates`);
  }
});

test("every Lean and JSON block of the writer's skill is a run of lines of a template, which a Lean-running test holds to both gates", () => {
  const sources = TEMPLATES.map((template) => readFileSync(join(TEMPLATE_DIR, template.path), "utf8"));
  const blocks = fencedBlocks(skill("factory-writing")).filter((block) => block.language === "lean" || block.language === "json");
  assert.ok(blocks.length >= 4, "the skill shows the shapes the writer must keep");
  for (const block of blocks) {
    assert.ok(sources.some((source) => isRunOfLines(block.lines, source)), `this block is in no template:\n${block.lines.join("\n")}`);
  }
  assert.deepEqual(fencedBlocks(agent("factory-writer")), [], "the writer's definition shows no shape of its own");
});

test("the writer builds with `make build` and never starts Lake itself", () => {
  const text = agent("factory-writer");
  body("factory-writer", text, "`make build COMPONENT=<name>`");
  assert.deepEqual(codeSpans(text).filter((span) => /^\s*(?:lake|lean)\s/.test(span)), [], "a Lake or Lean command line");
});

test("the reader answers the three things for each goal, in the form the bundle's README gives", () => {
  const text = agent("factory-reader");
  for (const part of [
    "Guarantees:", "Does not say:", "Empty:", "true of any code", "true of no code", "every comment and doc comment removed", "`README.md`",
    "neither the bundle nor Lean itself", "Write nothing before the first block and nothing after the `Gaps:` line",
  ]) body("factory-reader", text, part);
  // The answer form in the README is the indented block; the agent's definition must hold the same lines.
  const form = renderBundleReadme("sample", 2, []).split("\n").filter((line) => line.startsWith("    ")).map((line) => line.trim());
  assert.equal(form.length, 4, "the README's answer form is four lines");
  const mine = fencedBlocks(text).flatMap((block) => block.lines.map((line) => line.trim()));
  assert.deepEqual(form.filter((line) => !mine.includes(line)), []);
});

test("the breaker holds each attack the brief names and stays in its scratch folder", () => {
  const text = agent("factory-breaker");
  for (const part of [
    "The implementation that does nothing. Always.", "Collisions", "separator", "Vacuous quantifiers", "Assumptions that contradict each other",
    "A world too small", "false for any code", "no wrong code could fail", "`breaker/<name>/`", "a file that compiles", "`Finding: `",
  ]) body("factory-breaker", text, part);
});

test("the gate agent names the four goals it may run, the three gates and the component gates, says the final gate is not its own, and relays word for word", () => {
  const text = agent("factory-gate");
  for (const part of [
    "`make factory-proof-gate COMPONENT=<name>`", "`make factory-evidence-gate COMPONENT=<name>`", "`make factory-connect-gate COMPONENT=<name>`", "`make factory-component-gates`",
    "The final gate, `make factory-final-gate`, is not yours.", "CI and the person run it",
    "word for word", "It repairs nothing and judges nothing", "in the foreground", "`verdict file: <path>`", "`OBSERVED-RERUN pass`",
    "`COMPONENT GATES green:`", "`COMPONENT GATES red:`",
  ]) body("factory-gate", text, part);
  const gateGoals = GOAL_NAMES.filter((name) => name.startsWith("factory-"));
  assert.deepEqual(gateGoals, ["factory-proof-gate", "factory-evidence-gate", "factory-connect-gate", "factory-component-gates", "factory-final-gate"], "the makefile's gate goals");
  assert.deepEqual(unknown(makeGoals(text), gateGoals), []);
  // The goals its table offers are the makefile's gate goals without the final gate, in the makefile's order.
  const offered = tableRows(text).flatMap((cells) => spansOf(cells[0] ?? "")).filter((span) => span.startsWith("make ")).map((span) => span.split(" ")[1] ?? "");
  assert.deepEqual(offered, gateGoals.filter((name) => name !== "factory-final-gate"));
  // Each heading it relays is one the component gates' recipe prints.
  const recipe = makefileText();
  for (const heading of codeSpans(text).filter((span) => span.startsWith("=== "))) {
    const fixed = heading.slice("=== ".length, heading.indexOf(": <name> ==="));
    assert.ok(heading.endsWith(": <name> ===") && recipe.includes(`echo "=== ${fixed}: $$name$$beside ==="`), `the makefile prints no such heading: ${heading}`);
  }
});

// ---------------------------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------------------------

test("the commands folder holds exactly the eight commands, each with its frontmatter and who decides what", () => {
  assert.deepEqual(namesIn("commands"), [...COMMANDS].sort());
  for (const [name, text] of commands) {
    const keys = frontmatter(text);
    assert.ok(keys !== null, `${name}: no frontmatter`);
    assert.deepEqual([...keys.keys()], ["description", "argument-hint"], name);
    assert.equal(keys.get("argument-hint"), "<component>", name);
    assert.equal(yamlProblem(keys.get("description") ?? ""), null, `${name}: description`);
    body(name, text, "## Who decides what");
    body(name, text, "**The person decides**");
    body(name, text, "**Lean and the gate decide**");
    body(name, text, "$ARGUMENTS");
  }
});

test("every step of FACTORY.md from 0 to 15 is covered by exactly one command", () => {
  // The range comes from the headings of FACTORY.md itself, so a step added there turns this red.
  const process = readFileSync(join(REPO, "FACTORY.md"), "utf8");
  const numbered = [...process.matchAll(/^#{2,3} Step ([0-9]+)\. /gm)].map((match) => Number(match[1]));
  assert.deepEqual(numbered, Array.from({ length: 16 }, (_, index) => index));
  const steps = new Map([...commands].map(([name, text]) => [name, stepsOf(text)] as const));
  assert.deepEqual(coverageProblems(steps, numbered[0] ?? 0, numbered[numbered.length - 1] ?? 0), []);
  assert.deepEqual(Object.fromEntries(steps), {
    goals: [0, 1, 2], spec: [3, 4], freeze: [5], prove: [6, 7, 8, 9], understand: [10, 11, 12], connect: [13, 14], report: [15], gate: [],
  });
});

test("the loop-backs of FACTORY.md's fourth paragraph are stated, each in the command that hands the work back", () => {
  const process = readFileSync(join(REPO, "FACTORY.md"), "utf8");
  // The three sentences are FACTORY.md's own; if it rewords them, the commands follow.
  for (const part of ["A failed proof goes back to the writer", "a reading that differs goes back to the Lean goals", "A weak goal or a model gap found by the tools goes back to the person"]) {
    assert.ok(holds(process, part), `FACTORY.md no longer says: ${part}`);
  }
  body("prove", command("prove"), "A failed proof goes back to the writer.");
  body("gate", command("gate"), "A failed proof goes back to the writer.");
  body("spec", command("spec"), "A reading that differs goes back to the Lean goals.");
  body("understand", command("understand"), "A weak goal or a model gap found by the tools goes back to the person.");
  body("freeze", command("freeze"), "A changed goal goes back to the person and is frozen again.");
});

test("/spec offers the comparisons, the choices and the marks that read-back.ts takes, and no other", () => {
  assert.deepEqual(tableRowIds(command("spec")), [...COMPARISONS, ...CHOICES, ...FINDING_MARKS]);
  // Amendment 6: what each choice means is what the tool then waits for.
  const row = (id: string): string => tableRows(command("spec")).find((cells) => spansOf(cells[0] ?? "")[0] === id)?.[1] ?? "";
  assert.match(row("keep-lean"), /The Lean stays\. The person rewrites the sentence/);
  assert.match(row("change-lean"), /goes back to the writer/);
  assert.match(row("change-sentence"), /The person rewrites the goal.*translates the new sentence again/);
});

test("/spec takes each step from the actor `read-back.ts status` names, and reads back through `save`", () => {
  const text = command("spec");
  const status = fencedBlocks(text).flatMap((block) => block.lines.map((line) => line.trim()));
  assert.ok(status.includes("node .claude/factory/bin/read-back.ts status <component> --readings"), "/spec runs status");
  body("spec", text, "do what its first `BLOCKED` line says");
  // Each actor /spec dispatches on is one the tool's own lines name.
  const tool = ["blockers.ts", "direction.ts", "commands.ts"].map((file) => readFileSync(join(KIT, "src", "readback", file), "utf8")).join("\n");
  for (const [said, inTool] of [
    ["`next: the writer …`", 'next("writer"'],
    ["`next: the main session runs the read-back …`", RUN_READ_BACK.slice(0, "runs the read-back".length)],
    ["`next: the main session compares …`", 'next("main session", `compares the reading'],
    ["`next: the person …`", 'next("person"'],
  ] as const) {
    body("spec", text, said);
    assert.ok(tool.includes(inTool), `read-back.ts prints no such line: ${inTool}`);
  }
  // The read-back runs through save, and records each reading from where save writes it.
  const lines = toolLines(text).map((line) => `${line.bin} ${line.args}`);
  assert.ok(lines.includes("read-back save <component> --answer <transient>/readings/<component>/answer.txt"), "/spec saves the reader's answer");
  assert.ok(lines.includes("read-back record <component> --goal <N> --reading <transient>/readings/<component>/goal-<N>.txt --comparison <comparison>"), "/spec records what save wrote");
  assert.match(RUN_READ_BACK, /\(bundle, a fresh reader, save, record\)$/);
});

test("/report runs one goal that runs the gates itself, and relays the tool's own lines", () => {
  const text = command("report");
  // Amendment 5: `make report` runs the gates in its own recipe; no gate agent stands in front of it.
  const lines = makeLines(text);
  assert.ok(lines.some((line) => line.goal === "report" && line.variables.includes("PARANOID=1")), "make report with PARANOID=1");
  assert.deepEqual(lines.filter((line) => line.goal === "factory-proof-gate" || line.goal === "factory-evidence-gate"), []);
  for (const part of ["It never reads a verdict file it finds", "That means: the report is not clean.", "Relay each `not clean:` line as printed", "Never restate a status in other words"]) body("report", text, part);
});

test("/gate lists every check of the gate and every line of the auditor, in the order the gate prints them", () => {
  const proof = gateCheckIds("proof");
  const evidence = gateCheckIds("evidence");
  const connect = gateCheckIds("connect");
  const gateIds = [...proof, ...evidence.filter((id) => !proof.includes(id))];
  // The connect gate's own checks go where it prints them: each after the check before it in its
  // order, past the summary checks of the other two gates, which it does not print.
  connect.forEach((id, index) => {
    if (gateIds.includes(id)) return;
    let at = gateIds.indexOf(connect[index - 1] ?? "") + 1;
    while (at < gateIds.length && !connect.includes(gateIds[at] ?? "")) at += 1;
    gateIds.splice(at, 0, id);
  });
  assert.deepEqual(connect.slice(-1), ["observed-goals"]);
  assert.ok(gateIds.length >= 15, "the gate printed its checks");
  assert.deepEqual(tableRowIds(command("gate")), [...gateIds, ...auditLineKinds()]);
  for (const form of obligationIdForms()) body("gate", command("gate"), `\`${form}\``);
});

// ---------------------------------------------------------------------------------------------
// CLAUDE.md
// ---------------------------------------------------------------------------------------------

test("CLAUDE.md is short, includes nothing, and names the commands, agents and skills that exist", () => {
  assert.ok(claudeMd.trimEnd().split("\n").length < 30, "CLAUDE.md is under 30 lines");
  assert.doesNotMatch(claudeMd, /^\s*(?:- )?@\S/m, "CLAUDE.md imports no other file");
  for (const name of COMMANDS) body("CLAUDE.md", claudeMd, `\`/${name}\``);
  for (const name of [...AGENTS, ...SKILLS]) body("CLAUDE.md", claudeMd, `\`${name}\``);
  for (const part of ["`VERDICT green`", "`; next: the writer …`", "`; next: the main session …`", "`; next: the person …`"]) body("CLAUDE.md", claudeMd, part);
});

// ---------------------------------------------------------------------------------------------
// All of them: goals, tools, files, words
// ---------------------------------------------------------------------------------------------

test("every make goal and make variable is one the workspace makefile has", () => {
  const variables = parseMakeVariables(makefileText());
  assert.ok(GOAL_NAMES.length >= 15 && variables.includes("COMPONENT"), "the makefile was read");
  for (const [name, text] of all) {
    assert.deepEqual(unknown(makeGoals(text), GOAL_NAMES), [], `${name}: make goals`);
    const used = makeLines(text).flatMap((line) => line.variables.map((variable) => variable.slice(0, variable.indexOf("="))));
    assert.deepEqual(unknown(used, variables), [], `${name}: make variables`);
  }
});

test("every make line is one the makefile accepts as written (`make -n`)", () => {
  const tried = new Set<string>();
  for (const [name, text] of all) {
    for (const line of makeLines(text)) {
      const goal = GOALS.find((candidate) => candidate.name === line.goal);
      // A goal that starts make again would run under -n; its name was checked above. A bare
      // goal that needs a component is a mention of the goal, not a line to run.
      if (goal === undefined || goal.recursive || (goal.needsComponent && line.variables.length === 0)) continue;
      const args = [line.goal, ...line.variables.map((variable) => fill(variable, VALUES).replace(/"/g, ""))];
      assert.deepEqual(args.flatMap(unfilled), [], `${name}: a placeholder nobody fills in: make ${args.join(" ")}`);
      if (tried.has(args.join(" "))) continue;
      tried.add(args.join(" "));
      const made = ran("make", ["-n", ...args], WORKSPACE);
      assert.equal(made.status, 0, `${name}: make ${args.join(" ")}: ${made.stderr}`);
    }
  }
  assert.ok(tried.size >= 10, "make lines were tried");
});

test("every tool is one bin/ holds", () => {
  for (const [name, text] of all) assert.deepEqual(unknown(binNames(text), BINS), [], `${name}: tools`);
});

/** Runs one tool line of a document against the scratch workspace, as the documents write it. */
function tryTool(bin: string, args: string): Ran {
  const argv = words(fill(args, VALUES).replace(/…/g, ""));
  assert.deepEqual(argv.flatMap(unfilled), [], `a placeholder nobody fills in: ${bin}.ts ${args}`);
  const elsewhere = binSource(bin).includes("--components-dir") ? ["--components-dir", join(scratch, "components")] : [];
  return ran(process.execPath, [join(KIT, "bin", `${bin}.ts`), ...argv, ...elsewhere], scratch);
}

function isUsageError(outcome: Ran): boolean {
  return outcome.status === 2 && outcome.stderr.startsWith("usage:");
}

test("every tool line is accepted by the tool's own argument reader, and no tool crashes on it", () => {
  // The planted wrong line first: a comparison the tool does not know is a usage error.
  assert.equal(isUsageError(tryTool("read-back", "record <component> --goal <N> --reading <file> --comparison similar")), true);
  assert.equal(isUsageError(tryTool("freeze", "<component> --unfreeze --approved-by <name>")), true);

  const tried = new Set<string>();
  for (const [name, text] of all) {
    for (const line of toolLines(text)) {
      const key = `${line.bin} ${line.args}`;
      if (!BINS.includes(line.bin) || tried.has(key)) continue;
      tried.add(key);
      const outcome = tryTool(line.bin, line.args);
      assert.equal(isUsageError(outcome), false, `${name}: ${key}: the tool answers with its usage line`);
      assert.doesNotMatch(outcome.stderr, /\n\s+at .+:[0-9]+:[0-9]+\)?/, `${name}: ${key}: the tool stopped with a stack trace`);
    }
  }
  assert.ok(tried.size >= 15, "tool lines were tried");
});

test("every file name is one the kit knows", () => {
  assert.notEqual(fileProblem("Speck.lean"), null);
  assert.notEqual(fileProblem("components/<component>/notes.md"), null);
  for (const [name, text] of all) {
    assert.deepEqual([...new Set(fileTokens(text))].map(fileProblem).filter((problem) => problem !== null), [], `${name}: file names`);
  }
});

test("commands start only the four agents, and give the writer only its tasks", () => {
  for (const [name, text] of all) {
    const spans = codeSpans(text);
    const started = spans.flatMap((span) => span.match(/\bfactory-[a-z]+\b/g) ?? []);
    const goalStems = GOAL_NAMES.filter((goal) => goal.startsWith("factory-")).map((goal) => /^factory-[a-z]+/.exec(goal)?.[0] ?? "");
    assert.deepEqual(unknown(started, [...AGENTS, ...SKILLS, ...goalStems]), [], `${name}: agent and skill names`);
    const tasks = spans.flatMap((span) => [...span.matchAll(/^Task: ([a-z-]+)$/g)].map((match) => match[1] ?? ""));
    assert.deepEqual(unknown(tasks, WRITER_TASKS), [], `${name}: writer tasks`);
  }
});

test("the lines of the tools are quoted as the tools print them", () => {
  const everything = [...all.values()].join("\n");
  for (const quoted of QUOTED_OUTPUT) {
    assert.ok(readFileSync(join(WORKSPACE, quoted.in), "utf8").includes(quoted.text), `${quoted.in} no longer holds: ${quoted.text}`);
    assert.ok(holds(everything, quoted.text), `no document quotes "${quoted.text}" any more: take it off the list`);
  }
  const known = [...QUOTED_OUTPUT.map((quoted) => quoted.text), ...verdictLines()];
  assert.deepEqual(verdictLines(), ["VERDICT green", "VERDICT red"]);
  assert.deepEqual(misquoted("The last line is `REPORT ok`, after `VERDICT blue`.", known), ["REPORT ok", "VERDICT blue"]);
  for (const [name, text] of all) assert.deepEqual(misquoted(text, known), [], `${name}: a line no tool prints`);
});

test("no inline span is broken over two lines", () => {
  for (const [name, text] of all) assert.deepEqual(brokenSpans(text), [], name);
});

test("no file says the two things the factory never claims, by the kit's own claims check", () => {
  assert.equal(checkClaims("This is a verified system.\n").length, 1);
  for (const [name, text] of all) assert.deepEqual(checkClaims(text), [], name);
});
