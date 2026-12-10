import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { classifyPath } from "../../src/component/closed-world.ts";
import { parseModelFile, readModelFile } from "../../src/component/manifest.ts";
import { certificateModule, certificatePath } from "../../src/component/modules.ts";
import { copyFixture, withTempDir } from "./helpers.ts";

function model(): Record<string, unknown> {
  return {
    state: "Model.State",
    event: "Model.Event",
    machine: "Model.machine",
    bounds: ["One button and one bell.", "At most two presses are counted."],
    switches: [
      { id: "dedupe", kind: "rule", sentence: "A second press is ignored.", machine: "Model.without_dedupe" },
      { id: "genuine", kind: "assumption", sentence: "A press arrives only if the button was pressed.", machine: "Model.without_genuine" },
    ],
    questions: [
      { id: "Q1", sentence: "Can the bell ring twice?", bad: "Model.Q1" },
      { id: "Q2", sentence: "Can the bell ring with no press?", bad: "Model.Q2" },
    ],
  };
}

function problemsAfter(change: (model: Record<string, unknown>) => void): string[] {
  const value = model();
  change(value);
  const result = parseModelFile(JSON.stringify(value));
  return result.ok ? [] : result.problems;
}

function listOf(value: Record<string, unknown>, key: string): Record<string, unknown>[] {
  return value[key] as Record<string, unknown>[];
}

test("an absent model.json is null: the model is optional", () => {
  withTempDir((dir) => {
    assert.deepEqual(readModelFile(copyFixture("bell", dir)), { ok: true, value: null });
  });
});

test("a well-formed model.json reads as the typed value", () => {
  withTempDir((dir) => {
    const component = copyFixture("bell", dir);
    writeFileSync(join(component, "model.json"), JSON.stringify(model()));
    assert.deepEqual(readModelFile(component), { ok: true, value: model() });
  });
  assert.deepEqual(problemsAfter((m) => { m["switches"] = []; m["bounds"] = []; }), []);
});

test("unknown and missing keys are problems", () => {
  assert.deepEqual(problemsAfter((m) => { m["version"] = 2; }), ["model.json: version is an unknown key"]);
  assert.deepEqual(problemsAfter((m) => { delete m["bounds"]; }), ["model.json: bounds is missing"]);
  assert.deepEqual(problemsAfter((m) => { listOf(m, "switches")[0]!["off"] = true; }), ["model.json: switches[0].off is an unknown key"]);
  assert.deepEqual(problemsAfter((m) => { delete listOf(m, "questions")[1]!["bad"]; }), ["model.json: questions[1].bad is missing"]);
});

test("wrong types and malformed names are problems", () => {
  assert.match(problemsAfter((m) => { m["state"] = "Model State"; })[0] ?? "", /state must be a Lean name/);
  assert.match(problemsAfter((m) => { m["bounds"] = "none"; })[0] ?? "", /bounds must be a list/);
  assert.match(problemsAfter((m) => { m["bounds"] = [""]; })[0] ?? "", /bounds\[0\] must be one line of text/);
  assert.match(problemsAfter((m) => { m["bounds"] = [3]; })[0] ?? "", /bounds\[0\] must be one line of text/);
  assert.match(problemsAfter((m) => { listOf(m, "switches")[0]!["kind"] = "law"; })[0] ?? "", /switches\[0\]\.kind must be "rule" or "assumption"/);
  assert.match(problemsAfter((m) => { listOf(m, "switches")[0]!["sentence"] = " padded "; })[0] ?? "", /switches\[0\]\.sentence must be one line of text/);
  assert.match(problemsAfter((m) => { listOf(m, "questions")[0]!["bad"] = "Model.Q 1"; })[0] ?? "", /questions\[0\]\.bad must be a Lean name/);
});

test("ids must fit a Lean identifier and a file name", () => {
  for (const id of ["", "1st", "Q_1", "Q-1", "Q.1", "Q 1", "../Q"]) {
    assert.match(problemsAfter((m) => { listOf(m, "questions")[0]!["id"] = id; })[0] ?? "", /questions\[0\]\.id must start with a letter/, JSON.stringify(id));
  }
  for (const id of ["", "de_dupe", "de-dupe", "a.b", "a/b"]) {
    assert.match(problemsAfter((m) => { listOf(m, "switches")[0]!["id"] = id; })[0] ?? "", /switches\[0\]\.id must hold letters and digits only/, JSON.stringify(id));
  }
  assert.deepEqual(problemsAfter((m) => { listOf(m, "switches")[0]!["id"] = "2fa"; }), []);
});

test('no switch may be called "all": that name is the full machine', () => {
  for (const id of ["all", "ALL", "All"]) {
    const problems = problemsAfter((m) => { listOf(m, "switches")[0]!["id"] = id; });
    assert.equal(problems.length, 1, id);
    assert.match(problems[0] ?? "", /names the full machine$/, id);
  }
  // The planted collision: without the rule, the full machine and this switch would share one certificate file.
  assert.equal(certificatePath("Q1", null), certificatePath("Q1", "all"));
});

test("ids that differ only by case are the same file on a Mac, so they are refused", () => {
  assert.match(problemsAfter((m) => { listOf(m, "questions")[1]!["id"] = "q1"; })[0] ?? "", /a question id \(compared without case\) is used more than once/);
  assert.match(problemsAfter((m) => { listOf(m, "switches")[1]!["id"] = "DEDUPE"; })[0] ?? "", /a switch id \(compared without case\) is used more than once/);
});

test("a switch that removes nothing and a question that reuses a predicate are refused", () => {
  assert.match(problemsAfter((m) => { listOf(m, "switches")[0]!["machine"] = "Model.machine"; })[0] ?? "", /a Lean name is used more than once: machine "Model.machine", switches\[0\]\.machine "Model.machine"/);
  assert.match(problemsAfter((m) => { listOf(m, "switches")[1]!["machine"] = "Model.without_dedupe"; })[0] ?? "", /a Lean name is used more than once/);
  assert.match(problemsAfter((m) => { listOf(m, "questions")[1]!["bad"] = "Model.Q1"; })[0] ?? "", /a Lean name is used more than once/);
});

test("a model with no questions is refused: its gate would be green and say nothing", () => {
  assert.deepEqual(problemsAfter((m) => { m["questions"] = []; }), ["model.json: questions must list at least one question"]);
});

test("every id the reader accepts gives a certificate the closed world accepts, under the matching module", () => {
  const value = model();
  for (const question of listOf(value, "questions")) {
    for (const without of [null, ...listOf(value, "switches").map((entry) => entry["id"] as string)]) {
      const id = question["id"] as string;
      assert.deepEqual(classifyPath(certificatePath(id, without)), { kind: "generated", leanModule: certificateModule(id, without) });
    }
  }
  assert.equal(certificateModule("Q1", null), "Certs.Q1_all");
  assert.equal(certificatePath("Q1", "dedupe"), "Certs/Q1_dedupe.lean");
});
