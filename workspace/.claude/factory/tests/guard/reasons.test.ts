// The rule list as a whole: its ids, its order, and the form of every reason a rule can give.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RULES } from "../../src/guard/rules.ts";
import { BREAKER, GATE, MAIN, READER, WRITER, outcome, withWorkspace, type Caller, type Fixture } from "./helpers.ts";

const EXPECTED_ORDER = [
  "reader-runs-nothing",
  "reader-reads-the-bundle",
  "gate-writes-nothing",
  "gate-runs-gate-goals",
  "frozen-file",
  "record-file",
  "output-file",
  "agent-kit-files",
  "breaker-writes-scratch",
  "agent-unreadable-call",
  "agent-freeze",
  "agent-runs-production",
  "person-confirms-freeze",
  "person-confirms-resolve",
  "person-confirms-rows",
  "person-confirms-production",
  "agent-records-nothing",
  "agent-runs-no-rows",
  "shell-writes-frozen",
  "agent-unreadable-command",
  "agent-shell-writes-kit",
  "session-runs-rows",
  "writer-runs-kit-tools",
];

/** Rules that only ever allow: they have no refusal to word. */
const ALLOW_ONLY = ["session-runs-rows", "writer-runs-kit-tools"];

test("the rules are the expected ones, in the expected order, each with one line that says what it does", () => {
  assert.deepEqual(RULES.map((rule) => rule.id), EXPECTED_ORDER);
  for (const rule of RULES) {
    assert.match(rule.about, /^(everyone|every factory-\* agent|factory-(reader|gate|breaker|writer)|factory-\* agents|main session): /, rule.id);
    assert.ok(!rule.about.includes("\n"));
  }
});

test("order: a role that lives on a whitelist is decided before any rule that could widen it", () => {
  const at = (id: string): number => EXPECTED_ORDER.indexOf(id);
  assert.ok(at("reader-reads-the-bundle") < at("frozen-file"));
  assert.ok(at("gate-runs-gate-goals") < at("agent-freeze"));
  // The frozen files come before the breaker's allowance, so its scratch folder is no way to one.
  assert.ok(at("frozen-file") < at("breaker-writes-scratch"));
  assert.ok(at("record-file") < at("breaker-writes-scratch"));
  assert.ok(at("output-file") < at("breaker-writes-scratch"));
  // The production harness is refused to an agent before anything could allow it.
  assert.ok(at("agent-runs-production") < at("agent-unreadable-command"));
  // A named reason comes before the refusal of what cannot be read.
  assert.ok(at("agent-freeze") < at("agent-unreadable-command"));
  assert.ok(at("shell-writes-frozen") < at("agent-unreadable-command"));
  // The rows of the person and the refusal of rows.ts to an agent come before the refusal of what cannot be read.
  assert.ok(at("person-confirms-rows") < at("agent-unreadable-command"));
  assert.ok(at("agent-runs-no-rows") < at("agent-unreadable-command"));
  // The two allowances are the last rules: every rule that can refuse a command was asked before them.
  assert.equal(at("session-runs-rows"), EXPECTED_ORDER.length - 2);
  assert.equal(at("writer-runs-kit-tools"), EXPECTED_ORDER.length - 1);
});

type Call = { readonly tool: string; readonly input: Record<string, unknown>; readonly caller: Caller };

/** One call per rule and per reason the rule can give. */
function everyRefusal(f: Fixture): Call[] {
  const spec = join(f.bell, "Spec.lean");
  const bashBy = (command: string, caller: Caller): Call => ({ tool: "Bash", input: { command }, caller });
  const writeBy = (path: string, caller: Caller): Call => ({ tool: "Write", input: { file_path: path }, caller });
  return [
    bashBy("ls", READER),
    { tool: "Read", input: { file_path: join(f.bell, "goals.md") }, caller: READER },
    writeBy(join(f.draft, "Impl.lean"), GATE),
    bashBy("make test", GATE),
    writeBy(spec, MAIN),
    writeBy(join(f.bell, "frozen.sha256"), MAIN),
    writeBy(join(f.bell, "connect", "observed.json"), MAIN),
    writeBy(join(f.workspace, ".claude", "settings.local.json"), WRITER),
    writeBy(join(f.transient, "readback", "bell", "Spec.lean"), WRITER),
    writeBy(join(f.root, "home", ".claude", "settings.json"), WRITER),
    writeBy(join(f.draft, "Impl.lean"), BREAKER),
    { tool: "Write", input: {}, caller: WRITER },
    bashBy("make freeze COMPONENT=bell APPROVED_BY=x", WRITER),
    bashBy("make kit-freeze", WRITER),
    bashBy("node .claude/factory/bin/observe.ts bell", WRITER),
    bashBy("make observed-rerun COMPONENT=bell", { mode: "bypassPermissions" }),
    bashBy("make freeze COMPONENT=bell APPROVED_BY=x", { mode: "bypassPermissions" }),
    bashBy("node .claude/factory/bin/read-back.ts resolve bell --goal 1 --choice keep-lean --by x", { mode: "bypassPermissions" }),
    bashBy("node .claude/factory/bin/rows.ts answer bell --row 1 --says allowed --by x", { mode: "bypassPermissions" }),
    bashBy("node .claude/factory/bin/rows.ts generate bell", WRITER),
    bashBy("node .claude/factory/bin/read-back.ts record bell --goal 1 --reading r --comparison same", WRITER),
    bashBy(`rm ${spec}`, WRITER),
    bashBy(`rm ${join(f.bell, "approval.json")}`, WRITER),
    bashBy(`rm ${spec}`, { mode: "bypassPermissions" }),
    bashBy("git stash", WRITER),
    bashBy("rm `cat list`", WRITER),
    bashBy("echo x > makefile", WRITER),
    bashBy(`echo x > ${join(f.transient, "readback", "bell", "Spec.lean")}`, WRITER),
    bashBy("echo x > ~/.claude/settings.json", WRITER),
  ];
}

const IMPERATIVE = /^(Do not|Run|Read|Write|Leave|Send|Ask|Stop|Report|Put|Give|Open|Name|Relay|Add) /;

test("every deny reason is one or two short sentences, starts with what to do, and holds no line break", () => {
  withWorkspace((f) => {
    // `git stash` names no path; it is refused only where a repository holds the frozen files.
    mkdirSync(join(f.workspace, ".git"));
    const seen = new Set<string>();
    for (const call of everyRefusal(f)) {
      const result = outcome(f, call.tool, call.input, call.caller);
      assert.ok(result !== null, JSON.stringify(call));
      assert.equal(result.decision, "deny", JSON.stringify(call));
      seen.add(result.rule);
      const reason = result.reason;
      assert.match(reason, IMPERATIVE, reason);
      assert.ok(!reason.includes("\n"), reason);
      assert.ok(reason.length <= 420, `${reason.length} characters: ${reason}`);
      // A sentence ends at `.`, `!` or `?` followed by a space or the end; a dot inside a file name does not count.
      const sentences = reason.split(/[.!?](?:\s+|$)/).filter((part) => part.trim() !== "");
      assert.ok(sentences.length >= 1 && sentences.length <= 2, `${sentences.length} sentences: ${reason}`);
      assert.match(reason, /[.]$/, reason);
    }
    // Every rule can deny, and each was asked at least once.
    for (const id of EXPECTED_ORDER.filter((rule) => !ALLOW_ONLY.includes(rule))) assert.ok(seen.has(id), `no refusal of ${id} was checked`);
    for (const id of ALLOW_ONLY) assert.ok(!seen.has(id), `${id} refused a call`);
  });
});

test("the questions put to the person say what is at stake and what a yes means", () => {
  withWorkspace((f) => {
    const freeze = outcome(f, "Bash", { command: "make freeze COMPONENT=bell APPROVED_BY=x" });
    assert.equal(freeze?.decision, "ask");
    assert.equal(freeze?.reason, "This freezes the goals of a component, which approves them, or thaws them, which opens them to change. Confirm a freeze only if you, the person, approve the statements as they stand; confirm a thaw only if you mean to change a goal.");
    const write = outcome(f, "Bash", { command: `rm ${join(f.bell, "frozen.sha256")}` });
    assert.equal(write?.decision, "ask");
    assert.equal(write?.reason, "This command can change `components/bell/frozen.sha256`, a record that only freeze.ts, read-back.ts and rows.ts write. A changed goal goes back to the person: confirm only if that is you.");
    const answer = outcome(f, "Bash", { command: "node .claude/factory/bin/rows.ts answer bell --row 1 --says forbidden --by x" });
    assert.equal(answer?.decision, "ask");
    assert.equal(answer?.reason, "This records your own word about a behaviour row (`rows.ts answer`, `add` or `resolve`): an answer given without seeing Lean's verdict, a row of your own, or a choice. Confirm only if the answer or the choice in the command is yours.");
    const harness = outcome(f, "Bash", { command: "node .claude/factory/bin/observe.ts bell" });
    assert.equal(harness?.decision, "ask");
    assert.equal(harness?.reason, "This runs the production harness: the component's adapter and production's own code, with your rights, and it writes or checks connect/observed.json. Confirm only if you, the person, mean to run that code.");
    const output = outcome(f, "Bash", { command: `cp /dev/null ${join(f.bell, "Observed.lean")}` });
    assert.equal(output?.decision, "ask");
    assert.equal(output?.reason, "This command can change `components/bell/Observed.lean`, which only connect.ts observed writes, from production's observed step. Confirm only if you, the person, mean to replace what the tool wrote.");
  });
});

test("every refusal of a frozen file or a record names the person, and the frozen ones name the gate's hash check", () => {
  withWorkspace((f) => {
    const frozen = [outcome(f, "Edit", { file_path: join(f.bell, "Spec.lean") }), outcome(f, "Bash", { command: `rm ${join(f.bell, "Spec.lean")}` }, WRITER)];
    for (const result of frozen) {
      assert.match(result?.reason ?? "", /a changed goal goes back to the person/);
      assert.match(result?.reason ?? "", /the gate's hash check, not this guard, is what a verdict rests on/);
    }
    const records = [outcome(f, "Write", { file_path: join(f.draft, "approval.json") }), outcome(f, "Bash", { command: `rm ${join(f.bell, "approval.json")}` }, WRITER)];
    for (const result of records) assert.match(result?.reason ?? "", /a changed goal goes back to the person/);
  });
});
