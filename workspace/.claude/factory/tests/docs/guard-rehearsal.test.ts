// A rehearsal of the documents against the guard: every command line an agent definition or a
// command tells somebody to run is put to the guard's own rules, in the role that would run it.
//
// CLAIM. When this file passes, in a workspace with one frozen component:
// - the guard allows the gate agent each goal its definition names, with and without PARANOID=1,
//   and refuses it the final gate, which the definition names as not its own;
// - it allows the writer each goal and tool its definition lists as allowed, in the plain form;
// - it has no rule for the two goals the writer's definition says it has no rule for;
// - it refuses no command line that a command tells the main session to run, asks the person
//   before the freeze, the thaw and every `read-back.ts resolve`, and refuses those in a session
//   that skips permission prompts;
// - each prompt a command gives a gate agent names a goal the guard allows that agent;
// - the refusals the definitions tell the reader, the breaker and the writer about are real;
// - the writer and the breaker may open the skill files their definitions tell them to read, and
//   the reader may not;
// - the main session may write the reader's answer and the readings where /spec puts them, and
//   the reader may not read them.
//
// WHAT IT LEAVES OUT. The guard is asked through its rules, not through a running Claude Code
// session: whether a hook is live, how an `ask` reaches the person, and what Claude Code's own
// permission rules say to a call the guard has no rule for are not shown here.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { decide } from "../../src/guard/decide.ts";
import { readRequest } from "../../src/guard/request.ts";
import type { Decision } from "../../src/guard/types.ts";
import { worldAt } from "../../src/guard/world.ts";
import { agent, commands, skills } from "./docs.ts";
import { codeSpans, fencedBlocks, fill, sectionOf, spansOf, tableRows, unfilled } from "./doc-rules.ts";

// A throw-away workspace: `sample` is frozen, `draft` is not. The transient directory lies outside it.
const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-rehearsal-")));
after(() => rmSync(root, { recursive: true, force: true }));
const workspace = join(root, "workspace");
const transient = join(root, "transient");
const FROZEN = ["Spec.lean", "factory.json", "goals.md", "world.md"];
for (const component of ["sample", "draft"]) {
  mkdirSync(join(workspace, "components", component), { recursive: true });
  for (const file of FROZEN) writeFileSync(join(workspace, "components", component, file), "");
}
writeFileSync(join(workspace, "components", "sample", "frozen.sha256"), FROZEN.map((file) => `${"0".repeat(64)}  ${file}\n`).join(""));
mkdirSync(join(workspace, ".claude"), { recursive: true });
const world = worldAt(workspace, { FACTORY_TRANSIENT_DIR: transient });

const VALUES: Readonly<Record<string, string>> = {
  component: "sample", name: "sample", N: "1", K: "1", file: join(transient, "readings", "sample", "goal-1.txt"), comparison: "same",
  choice: "keep-lean", mark: "handled", id: "Q1", switch: "dedupe", transient,
  k: "1", "allowed|forbidden": "allowed", flags: "pressed", calls: "press", answers: "ring",
};

function filled(line: string): string {
  const text = fill(line, VALUES).replace(/…/g, "");
  assert.deepEqual(unfilled(text), [], `a placeholder nobody fills in: ${line}`);
  return text;
}

type Who = { readonly agent?: string; readonly mode?: string };

/** What the guard decides for one tool call, or "none" when no rule answers. */
function ruling(who: Who, tool: string, value: string): Decision | "none" {
  const key = tool === "Bash" ? "command" : "file_path";
  const read = readRequest({
    hook_event_name: "PreToolUse",
    tool_name: tool,
    tool_input: { [key]: value },
    cwd: workspace,
    permission_mode: who.mode ?? "default",
    ...(who.agent === undefined ? {} : { agent_type: who.agent }),
  });
  assert.equal(read.kind, "request", `the guard could not read the call: ${tool} ${value}`);
  return read.kind === "request" ? (decide(read.request, world)?.decision ?? "none") : "none";
}

const MAIN: Who = {};
const UNASKED: Who = { mode: "bypassPermissions" };
const WRITER: Who = { agent: "factory-writer" };
const READER: Who = { agent: "factory-reader" };
const BREAKER: Who = { agent: "factory-breaker" };
const GATE: Who = { agent: "factory-gate" };

function isCommandLine(span: string): boolean {
  return /^(?:make [a-z]|node \.claude\/factory\/bin\/[a-z-]+\.ts )/.test(span);
}

/** The steps that are the person's own: the guard asks before each. Running production's code through the harness is one, and so is every answer and choice about a row. */
function isThePersons(command: string): boolean {
  return /^make (?:freeze|observed-rerun)\b/.test(command) || /\/freeze\.ts\b/.test(command) || /\/read-back\.ts resolve\b/.test(command) || /\/observe\.ts\b/.test(command) || /\/rows\.ts (?:answer|add|resolve)\b/.test(command);
}

/** The main session's own steps of the rows, which the guard lets it run with no prompt. */
function isTheSessionsRows(command: string): boolean {
  return /^node \.claude\/factory\/bin\/rows\.ts (?:generate|ask|check) /.test(command);
}

test("the gate agent may run each goal its definition names, with and without PARANOID=1, and nothing beside it", () => {
  const goals = tableRows(agent("factory-gate")).flatMap((cells) => spansOf(cells[0] ?? "")).filter((span) => span.startsWith("make "));
  assert.equal(goals.length, 4);
  for (const goal of goals) {
    const command = filled(goal);
    assert.equal(ruling(GATE, "Bash", command), "allow", command);
    if (command.includes("COMPONENT=")) assert.equal(ruling(GATE, "Bash", `${command} PARANOID=1`), "allow", `${command} PARANOID=1`);
  }
  assert.equal(ruling(GATE, "Bash", "make report COMPONENT=sample"), "deny");
  assert.equal(ruling(GATE, "Bash", "make factory-proof-gate COMPONENT=sample | tail -5"), "deny");
  assert.equal(ruling(GATE, "Write", join(workspace, "components", "sample", "Impl.lean")), "deny");
  // The goal its definition says is not its own: the final gate runs past one command's ten minutes.
  const notItsOwn = new Set(codeSpans(agent("factory-gate")).filter((span) => span.startsWith("make ") && !goals.includes(span)));
  assert.deepEqual([...notItsOwn], ["make factory-final-gate"]);
  assert.equal(ruling(GATE, "Bash", "make factory-final-gate"), "deny");
  assert.equal(ruling(GATE, "Bash", "make factory-component-gates"), "allow");
});

test("the writer may run each check of its tasks and each line of its list, in the plain form", () => {
  const text = agent("factory-writer");
  const checks = tableRows(text).filter((cells) => cells.length === 3).flatMap((cells) => spansOf(cells[2] ?? ""));
  const [allowed, beside] = sectionOf(text, "## What you run").split("**Plain form means");
  assert.ok(allowed !== undefined && beside !== undefined, "the section says what the plain form is");
  const lines = [...checks, ...codeSpans(allowed)].filter(isCommandLine);
  assert.ok(lines.length >= 20, "the writer's command lines were found");
  for (const line of new Set(lines)) {
    const command = filled(line.replace("<file>", "components/sample/Impl.lean"));
    assert.equal(ruling(WRITER, "Bash", command), "allow", command);
    if (/^make factory-/.test(command)) assert.equal(ruling(WRITER, "Bash", `${command} PARANOID=1`), "allow", `${command} PARANOID=1`);
  }
  // What the definition says of anything added, and of the two goals it names as having no rule.
  assert.equal(ruling(WRITER, "Bash", "make build COMPONENT=sample 2>&1 | tail -5"), "none");
  const noRule = codeSpans(beside).filter(isCommandLine);
  assert.deepEqual(noRule.map((line) => line.split(" ")[1]), ["typecheck", "lakefile"]);
  for (const line of noRule) assert.equal(ruling(WRITER, "Bash", filled(line)), "none", line);
});

test("the refusals the writer's definition names are real", () => {
  assert.equal(ruling(WRITER, "Bash", "node .claude/factory/bin/observe.ts sample"), "deny");
  assert.equal(ruling(WRITER, "Bash", "make observed-rerun COMPONENT=sample"), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, "components", "draft", "Observed.lean")), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, "components", "draft", "connect", "observed.json")), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, "components", "sample", "Spec.lean")), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, "components", "sample", "readback.json")), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, ".claude", "settings.local.json")), "deny");
  assert.equal(ruling(WRITER, "Write", join(workspace, "makefile")), "deny");
  assert.equal(ruling(WRITER, "Bash", "make freeze COMPONENT=sample APPROVED_BY=sample"), "deny");
  assert.equal(ruling(WRITER, "Bash", "node .claude/factory/bin/freeze.ts sample --thaw --approved-by sample"), "deny");
  for (const sub of ["record sample --goal 1 --reading x --comparison same", "resolve sample --goal 1 --choice keep-lean --by sample", "breaker sample --finding x"]) {
    assert.equal(ruling(WRITER, "Bash", `node .claude/factory/bin/read-back.ts ${sub}`), "deny", sub);
  }
  assert.equal(ruling(WRITER, "Bash", "make build COMPONENT=sample > build.log"), "deny");
  assert.equal(ruling(WRITER, "Bash", 'cd "$SCRATCH" && make build COMPONENT=sample > build.log'), "deny");
  // A file of its own task in a component that is not frozen: the guard has no rule.
  assert.equal(ruling(WRITER, "Write", join(workspace, "components", "draft", "Spec.lean")), "none");
});

test("the reader may read its bundle by full path and nothing else, and may run nothing", () => {
  const bundle = filled("<transient>/readback/<component>/Spec.lean");
  assert.equal(ruling(READER, "Read", bundle), "allow");
  assert.equal(ruling(READER, "Read", join(transient, "readback", "sample", "README.md")), "allow");
  assert.equal(ruling(READER, "Read", "readback/sample/Spec.lean"), "deny");
  assert.equal(ruling(READER, "Read", filled("<transient>/readings/<component>/goal-<N>.txt")), "deny");
  assert.equal(ruling(READER, "Read", filled("<transient>/readings/<component>/answer.txt")), "deny");
  assert.equal(ruling(READER, "Read", join(workspace, "components", "sample", "goals.md")), "deny");
  assert.equal(ruling(READER, "Bash", "cat components/sample/goals.md"), "deny");
});

test("the breaker may write in its scratch folder and nowhere else, and the guard has no rule for what it runs there", () => {
  const scratch = join(transient, "breaker", "sample");
  assert.equal(ruling(BREAKER, "Write", join(scratch, "Findings", "DoNothing.lean")), "allow");
  assert.equal(ruling(BREAKER, "Write", join(scratch, "lakefile.toml")), "allow");
  assert.equal(ruling(BREAKER, "Write", join(workspace, "components", "sample", "Spec.lean")), "deny");
  assert.equal(ruling(BREAKER, "Write", join(workspace, "components", "draft", "Spec.lean")), "deny");
  assert.equal(ruling(BREAKER, "Bash", `node .claude/factory/bin/read-back.ts breaker sample --finding ${join(scratch, "Findings", "DoNothing.lean")}`), "deny");
  assert.equal(ruling(BREAKER, "Bash", "make freeze COMPONENT=sample APPROVED_BY=sample"), "deny");
  // What its definition says about paths in a shell command.
  assert.equal(ruling(BREAKER, "Bash", "lake build --wfail > build.log"), "deny");
  assert.equal(ruling(BREAKER, "Bash", 'cd "$SCRATCH" && lake build --wfail > build.log'), "deny");
  for (const command of [
    `mkdir -p ${scratch}/Findings && cp components/sample/Spec.lean ${scratch}/Spec.lean`,
    `shasum -a 256 ${scratch}/Spec.lean`,
    `cd ${scratch} && lake build --wfail`,
    `cd ${scratch} && grep -nwE 'sorry|admit|axiom|native_decide|unsafe' Findings/*.lean`,
  ]) assert.equal(ruling(BREAKER, "Bash", command), "none", command);
});

test("no command line of a command is refused to the main session, and the person's steps are asked", () => {
  let asked = 0;
  let tried = 0;
  for (const [name, text] of commands) {
    for (const line of fencedBlocks(text).flatMap((block) => block.lines.map((entry) => entry.trim())).filter(isCommandLine)) {
      const command = filled(line);
      tried += 1;
      if (isThePersons(command)) {
        asked += 1;
        assert.equal(ruling(MAIN, "Bash", command), "ask", `${name}: ${command}`);
        // The commands say so: in a session that skips permission prompts the guard refuses instead.
        assert.equal(ruling(UNASKED, "Bash", command), "deny", `${name}: ${command}`);
      } else if (isTheSessionsRows(command)) {
        assert.equal(ruling(MAIN, "Bash", command), "allow", `${name}: ${command}`);
      } else {
        assert.equal(ruling(MAIN, "Bash", command), "none", `${name}: ${command}`);
      }
    }
  }
  // The freeze (with and without DRAFT=1), the thaw, a choice about a goal, a mark on a finding,
  // the production harness and its re-run, and an answer to a row.
  assert.equal(asked, 8);
  assert.ok(tried >= 20, "the commands' lines were found");
});

test("every prompt a command gives a gate agent names a goal the guard allows that agent", () => {
  const PROMPT = "The goal to run: ";
  let prompts = 0;
  for (const [name, text] of commands) {
    for (const span of codeSpans(text).map((entry) => entry.trim()).filter((entry) => entry.startsWith(PROMPT))) {
      prompts += 1;
      const command = filled(span.slice(PROMPT.length));
      assert.equal(ruling(GATE, "Bash", command), "allow", `${name}: ${command}`);
    }
  }
  assert.ok(prompts >= 5, "the prompts were found");
});

test("the reader's prompt in /spec is a path the guard lets the reader open", () => {
  const prompt = codeSpans(commands.get("spec") ?? "").map((entry) => entry.trim()).find((entry) => entry.startsWith("Bundle: <transient>"));
  assert.ok(prompt !== undefined, "/spec shows the reader's prompt");
  assert.equal(ruling(READER, "Read", filled(prompt.slice("Bundle: ".length))), "allow");
});

test("the main session may write the person's sentences and a reading file, and never a frozen file or a record", () => {
  assert.equal(ruling(MAIN, "Write", join(workspace, "components", "draft", "goals.md")), "none");
  assert.equal(ruling(MAIN, "Write", filled("<transient>/readings/<component>/goal-<N>.txt")), "none");
  assert.equal(ruling(MAIN, "Write", filled("<transient>/readings/<component>/answer.txt")), "none");
  assert.equal(ruling(MAIN, "Write", join(workspace, "components", "sample", "goals.md")), "deny");
  assert.equal(ruling(MAIN, "Write", join(workspace, "components", "draft", "readback.json")), "deny");
  assert.equal(ruling(MAIN, "Write", join(workspace, "components", "draft", "frozen.sha256")), "deny");
});

test("the writer and the breaker may open the skill files their definitions name, and the reader may open none", () => {
  for (const [who, role] of [["factory-writer", WRITER], ["factory-breaker", BREAKER]] as const) {
    const named = [...agent(who).matchAll(/\.claude\/skills\/([a-z-]+)\/SKILL\.md/g)].map((match) => match[1] ?? "");
    assert.ok(named.length > 0, `${who} names a skill file`);
    for (const name of named) {
      assert.ok(skills.has(name), `${who} names a skill that does not exist: ${name}`);
      assert.equal(ruling(role, "Read", join(workspace, ".claude", "skills", name, "SKILL.md")), "none", `${who}: ${name}`);
    }
  }
  for (const name of skills.keys()) assert.equal(ruling(READER, "Read", join(workspace, ".claude", "skills", name, "SKILL.md")), "deny", name);
});
