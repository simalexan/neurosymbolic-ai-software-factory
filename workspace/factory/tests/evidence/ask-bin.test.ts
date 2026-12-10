// ask.ts: one question, the answer with its evidence in plain words, and the bounds every time.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs, run } from "../../bin/ask.ts";
import { installFixture, modelSource, smallModelJson, withTempDir, writeComponent } from "./helpers.ts";

const ASK = join(import.meta.dirname, "..", "..", "bin", "ask.ts");

const BELL_NO = `Question Q1: Can the bell ring twice?
Machine: Model.machine, the full model: every rule and assumption in place
Answer: no, in the model.
Evidence: 6 reachable states and 18 transitions, counted from the start state { pressed := false, rings := 0, light := false }. No listed state is bad, and every event leads from a listed state to a listed state.
Bounds of the model (model.json), part of every answer:
  - The count of rings stops at two.
This is the search tool's claim. It counts once the evidence gate has had Lean check its certificate.
`;

const BELL_YES = `Question Q1: Can the bell ring twice?
Machine: Model.without_once, the model without the rule "once": The bell rings only while it has not rung yet.
Answer: yes, in the model.
Evidence: the shortest order of events the tool found, 3 events from the start state { pressed := false, rings := 0, light := false }:
  1. Model.Event.press leads to { pressed := true, rings := 0, light := false }
  2. Model.Event.ring leads to { pressed := true, rings := 1, light := false }
  3. Model.Event.ring leads to { pressed := true, rings := 2, light := false }
Bounds of the model (model.json), part of every answer:
  - The count of rings stops at two.
This is the search tool's claim. It counts once the evidence gate has had Lean check its certificate.
`;

const COUNTER = `{ switches: [], events: ["up"], init: 0, step: (n) => n + 1, bad: { Q1: (n) => n === 3 }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`;

test("a \"no\" is printed with the number of states and transitions, and the bounds", async () => {
  await withTempDir(async (dir) => {
    installFixture("bell", dir);
    assert.deepEqual(await run(["bell", "--question", "Q1", "--components-dir", dir]), { code: 0, stdout: BELL_NO, stderr: "" });
  });
});

test("a \"yes\" is printed with the shortest order of events, and the bounds", async () => {
  await withTempDir(async (dir) => {
    installFixture("bell", dir);
    assert.deepEqual(await run(["bell", "--question", "Q1", "--without", "once", "--components-dir", dir]), { code: 0, stdout: BELL_YES, stderr: "" });
  });
});

test("a model without bounds says so with every answer, and a bad start state needs no event", async () => {
  await withTempDir(async (dir) => {
    writeComponent(dir, "tiny", smallModelJson(), modelSource(`{ switches: [], events: ["up"], init: 0, step: (n) => n, bad: { Q1: (n) => n === 0 }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    const outcome = await run(["tiny", "--question", "Q1", "--components-dir", dir]);
    assert.equal(outcome.code, 0);
    assert.deepEqual(outcome.stdout.split("\n").slice(2, 5), ["Answer: yes, in the model.", "Evidence: the start state 0 is already bad. No event is needed.", "Bounds of the model: model.json lists none."]);
  });
});

test("asking writes nothing", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    await run(["order", "--question", "Q2", "--without", "signature", "--components-dir", dir]);
    assert.deepEqual(readdirSync(component).sort(), ["Model.lean", "model.json", "tools"]);
  });
});

test("the tool never calls an answer more than a claim", async () => {
  await withTempDir(async (dir) => {
    installFixture("order", dir);
    for (const question of ["Q1", "Q2", "Q3"]) {
      for (const without of [[], ["--without", "signature"], ["--without", "dedupe"], ["--without", "paidFirst"]]) {
        const outcome = await run(["order", "--question", question, ...without, "--components-dir", dir]);
        assert.equal(outcome.code, 0);
        assert.equal(/proven|verified|guaranteed|PASS/i.test(outcome.stdout), false, outcome.stdout);
        assert.equal(outcome.stdout.includes(", in the model.\n"), true);
        assert.equal(outcome.stdout.includes("Bounds of the model (model.json), part of every answer:\n  - One order and one payment.\n"), true);
        assert.equal(outcome.stdout.endsWith("This is the search tool's claim. It counts once the evidence gate has had Lean check its certificate.\n"), true);
      }
    }
  });
});

test("beyond the state limit the tool refuses to answer, and a higher limit lets it", async () => {
  await withTempDir(async (dir) => {
    installFixture("grid", dir);
    const refused = await run(["grid", "--question", "Q1", "--max-states", "4899", "--components-dir", dir]);
    assert.deepEqual(refused, {
      code: 1,
      stdout: "FAIL Q1 all: more than 4899 states can be reached and none of the first 4899 is bad: no answer. Raise --max-states, or bound the model more tightly; Lean has to check every listed state\n",
      stderr: "",
    });
    const answered = await run(["grid", "--question", "Q1", "--max-states", "4900", "--components-dir", dir]);
    assert.equal(answered.code, 0);
    assert.equal(answered.stdout.includes("Evidence: 4900 reachable states and 9800 transitions"), true);
  });
});

test("the default limit is 20,000 states, and a \"yes\" within the limit is still given", async () => {
  await withTempDir(async (dir) => {
    writeComponent(dir, "endless", smallModelJson(), modelSource(`{ switches: [], events: ["up"], init: 0, step: (n) => n + 1, bad: { Q1: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    const refused = await run(["endless", "--question", "Q1", "--components-dir", dir]);
    assert.equal(refused.code, 1);
    assert.equal(refused.stdout.startsWith("FAIL Q1 all: more than 20000 states can be reached"), true);
    writeComponent(dir, "three", smallModelJson(), modelSource(COUNTER));
    const answered = await run(["three", "--question", "Q1", "--max-states", "10", "--components-dir", dir]);
    assert.equal(answered.code, 0);
    assert.equal(answered.stdout.includes("Answer: yes, in the model.\nEvidence: the shortest order of events the tool found, 3 events from the start state 0:\n"), true);
  });
});

test("usage errors exit 2 and print the usage line", async () => {
  const usage = "usage: ask.ts <component> --question <id> [--without <switch>] [--max-states <n>] [--components-dir <dir>]\n";
  for (const argv of [[], ["bell"], ["--question", "Q1"], ["bell", "extra", "--question", "Q1"], ["bell", "--question"], ["bell", "--question", "Q1", "--question", "Q2"], ["bell", "--question", "Q1", "--max-states", "0"], ["bell", "--question", "Q1", "--max-states", "1e3"], ["bell", "--question", "Q1", "--frobnicate"]]) {
    assert.deepEqual(await run(argv), { code: 2, stdout: "", stderr: usage }, argv.join(" "));
  }
  assert.equal(parseArgs(["bell", "--question", "Q1"])?.maxStates, 20_000);
  assert.equal(parseArgs(["bell", "--question", "Q1", "--max-states", "50000"])?.maxStates, 50_000);
});

test("no such component, no model, no such question and no such switch exit 2 and say which", async () => {
  await withTempDir(async (dir) => {
    installFixture("bell", dir);
    writeComponent(dir, "bare", null, null);
    assert.deepEqual(await run(["../bell", "--question", "Q1", "--components-dir", dir]), { code: 2, stdout: "", stderr: 'ask: not a component name: "../bell"\n' });
    assert.deepEqual(await run(["missing", "--question", "Q1", "--components-dir", dir]), { code: 2, stdout: "", stderr: "ask: no such component: missing\n" });
    assert.deepEqual(await run(["bare", "--question", "Q1", "--components-dir", dir]), {
      code: 2,
      stdout: "",
      stderr: "ask: bare has no model.json, so there is nothing to ask. A model is model.json, Model.lean and tools/model.ts.\n",
    });
    assert.deepEqual(await run(["bell", "--question", "Q7", "--components-dir", dir]), { code: 2, stdout: "", stderr: 'ask: no question "Q7" in model.json; it lists: Q1, Q2\n' });
    assert.deepEqual(await run(["bell", "--question", "Q1", "--without", "twice", "--components-dir", dir]), { code: 2, stdout: "", stderr: 'ask: no switch "twice" in model.json; it lists: once\n' });
    assert.deepEqual(await run(["bell", "--question", "Q1", "--without", "all", "--components-dir", dir]), { code: 2, stdout: "", stderr: 'ask: no switch "all" in model.json; it lists: once\n' });
  });
});

test("planted: a model that does not match its model.json is refused before any search", async () => {
  await withTempDir(async (dir) => {
    writeComponent(dir, "drift", smallModelJson(["dedupe"]), modelSource(`{ switches: ["dedup"], events: ["up"], init: 0, step: (n) => n, bad: { Q2: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    assert.deepEqual(await run(["drift", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout:
        'FAIL model tools/model.ts: switch ids of model.json missing here: "dedupe"\n' +
        'FAIL model tools/model.ts: switch ids that model.json does not list: "dedup"\n' +
        'FAIL model tools/model.ts: question ids of model.json missing here: "Q1"\n' +
        'FAIL model tools/model.ts: question ids that model.json does not list: "Q2"\n',
      stderr: "",
    });
  });
});

test("planted: a broken model.json, a missing tools/model.ts and one that cannot be loaded are each named", async () => {
  await withTempDir(async (dir) => {
    writeComponent(dir, "nojson", '{ "state": "Model.State" }', modelSource(COUNTER));
    const broken = await run(["nojson", "--question", "Q1", "--components-dir", dir]);
    assert.equal(broken.code, 1);
    assert.equal(broken.stdout.split("\n").filter((line) => line !== "").every((line) => line.startsWith("FAIL model model.json: ")), true, broken.stdout);

    writeComponent(dir, "notool", smallModelJson(), null);
    assert.deepEqual(await run(["notool", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout: "FAIL model tools/model.ts is missing: model.json needs the search tool's copy of the machine beside it\n",
      stderr: "",
    });

    writeComponent(dir, "syntax", smallModelJson(), "export default { switches: [\n");
    const syntax = await run(["syntax", "--question", "Q1", "--components-dir", dir]);
    assert.equal(syntax.code, 1);
    assert.match(syntax.stdout, /^FAIL model tools\/model\.ts could not be loaded: .+\n$/);
    assert.equal(syntax.stdout.includes(dir), false, "a message may not hold an absolute path");

    writeComponent(dir, "plain", smallModelJson(), "export default 7;\n");
    assert.deepEqual(await run(["plain", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout: "FAIL model tools/model.ts: the default export must be a model definition (use defineModel)\n",
      stderr: "",
    });

    writeComponent(dir, "shape", smallModelJson(), modelSource(`{ switches: [], events: [], init: 0, step: (n) => n, bad: { Q1: () => false }, key: String, leanState: String }`));
    assert.deepEqual(await run(["shape", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout: "FAIL model tools/model.ts: leanEvent is missing\nFAIL model tools/model.ts: events must list at least one event\n",
      stderr: "",
    });
  });
});

test("planted: a model whose own functions fail is refused in one line", async () => {
  await withTempDir(async (dir) => {
    writeComponent(dir, "throws", smallModelJson(), modelSource(`{ switches: [], events: ["up"], init: 0, step: () => { throw new Error("no such phase\\nat line 3"); }, bad: { Q1: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    assert.deepEqual(await run(["throws", "--question", "Q1", "--components-dir", dir]), { code: 1, stdout: "FAIL Q1 all: tools/model.ts failed: no such phase\n", stderr: "" });

    writeComponent(dir, "typo", smallModelJson(["dedupe"]), modelSource(`{ switches: ["dedupe"], events: ["up"], init: 0, step: (n, e, off) => (off.has("dedup") ? n : n), bad: { Q1: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    assert.deepEqual(await run(["typo", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout: 'FAIL Q1 all: tools/model.ts failed: step asked about the switch "dedup", which the model does not list in `switches`\n',
      stderr: "",
    });

    writeComponent(dir, "newline", smallModelJson(), modelSource(`{ switches: [], events: ["up"], init: 0, step: (n) => n, bad: { Q1: () => false }, key: String, leanState: () => "0\\n\\nset_option debug.skipKernelTC true", leanEvent: () => "Model.Event.up" }`));
    const newline = await run(["newline", "--question", "Q1", "--components-dir", dir]);
    assert.equal(newline.code, 1);
    assert.match(newline.stdout, /^FAIL Q1 all: tools\/model\.ts failed: leanState of the start state prints .* which cannot go into a certificate: .+\n$/);
    assert.equal(newline.stdout.split("\n").length, 2, "the refusal is one line");
  });
});

test("planted: evidence that fails the tool's own check is refused, with the first failing row", async () => {
  await withTempDir(async (dir) => {
    // The step answers differently every time it is asked: the list the search made does not survive a second look.
    writeComponent(dir, "fickle", smallModelJson(), modelSource(`(() => { let calls = 0; return { switches: [], events: ["up"], init: 0, step: (n) => { calls += 1; return calls <= 3 ? (n + 1) % 3 : 0; }, bad: { Q1: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }; })()`));
    assert.deepEqual(await run(["fickle", "--question", "Q1", "--components-dir", dir]), {
      code: 1,
      stdout: "FAIL Q1 all: the tool's own check refused its list: row 0 (0): event Model.Event.up leads to 0, but the list points at row 1, which holds 1\n",
      stderr: "",
    });
  });
});

test("run from the command line, the answer and the exit code are the same wherever it is started", async () => {
  await withTempDir(async (dir) => {
    installFixture("bell", dir);
    const argv = [ASK, "bell", "--question", "Q1", "--without", "once", "--components-dir", dir];
    const first = spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } });
    const second = spawnSync(process.execPath, argv, { cwd: import.meta.dirname, encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", TZ: "Asia/Tokyo", LC_ALL: "de_DE.UTF-8", FORCE_COLOR: "1" } });
    assert.deepEqual([first.status, first.stdout, first.stderr], [0, BELL_YES, ""]);
    assert.deepEqual([second.status, second.stdout, second.stderr], [0, BELL_YES, ""]);
    const missing = spawnSync(process.execPath, [ASK, "bell", "--question", "Q9", "--components-dir", dir], { encoding: "utf8" });
    assert.equal(missing.status, 2);
  });
});
