import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseWrongVersions, readWrongVersions } from "../../src/component/manifest.ts";
import { bellManifest, copyFixture, withTempDir } from "./helpers.ts";

function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { name: "noDedupe", mistake: "Forgets that the press can arrive twice.", implementation: "Wrong.noDedupe", goal: 1, theorem: "Wrong.noDedupe_breaks_goal1", ...overrides };
}

function problemsOf(wrong: unknown, goalIds: readonly number[] | null = [1, 2]): string[] {
  const result = parseWrongVersions(JSON.stringify(wrong), goalIds);
  return result.ok ? [] : result.problems;
}

test("an absent wrong.json is an empty list", () => {
  withTempDir((dir) => {
    const component = copyFixture("bell", dir);
    assert.deepEqual(readWrongVersions(component), { ok: true, value: { wrong: [] } });
  });
});

test("a well-formed wrong.json reads as the typed value", () => {
  withTempDir((dir) => {
    const component = copyFixture("bell", dir);
    const wrong = { wrong: [entry(), entry({ name: "ringsOnNoise", implementation: "Wrong.ringsOnNoise", goal: 2, theorem: "Wrong.ringsOnNoise_breaks_goal2" })] };
    writeFileSync(join(component, "wrong.json"), JSON.stringify(wrong));
    assert.deepEqual(readWrongVersions(component), { ok: true, value: wrong });
  });
});

test("one wrong handler may break two goals under two names", () => {
  assert.deepEqual(problemsOf({ wrong: [entry(), entry({ name: "noDedupe2", goal: 2, theorem: "Wrong.noDedupe_breaks_goal2" })] }), []);
});

test("unknown and missing keys are problems", () => {
  assert.deepEqual(problemsOf({ wrong: [], comment: "x" }), ["wrong.json: comment is an unknown key"]);
  assert.deepEqual(problemsOf({}), ["wrong.json: wrong is missing"]);
  assert.deepEqual(problemsOf({ wrong: [entry({ severity: "high" })] }), ["wrong.json: wrong[0].severity is an unknown key"]);
  const withoutGoal = entry();
  delete withoutGoal["goal"];
  assert.deepEqual(problemsOf({ wrong: [withoutGoal] }), ["wrong.json: wrong[0].goal is missing"]);
});

test("wrong types and malformed names are problems", () => {
  assert.match(problemsOf({ wrong: {} })[0] ?? "", /wrong must be a list/);
  assert.match(problemsOf({ wrong: ["noDedupe"] })[0] ?? "", /wrong\[0\] must be an object/);
  assert.match(problemsOf({ wrong: [entry({ goal: "1" })] })[0] ?? "", /wrong\[0\]\.goal must be a whole number from 1 up/);
  assert.match(problemsOf({ wrong: [entry({ goal: 0 })] })[0] ?? "", /wrong\[0\]\.goal must be a whole number from 1 up/);
  assert.match(problemsOf({ wrong: [entry({ implementation: "Wrong.no dedupe" })] })[0] ?? "", /wrong\[0\]\.implementation must be a Lean name/);
  assert.match(problemsOf({ wrong: [entry({ theorem: "" })] })[0] ?? "", /wrong\[0\]\.theorem must be a Lean name/);
  assert.match(problemsOf({ wrong: [entry({ mistake: "" })] })[0] ?? "", /wrong\[0\]\.mistake must be one line of text/);
  assert.match(problemsOf({ wrong: [entry({ mistake: "two\nlines" })] })[0] ?? "", /wrong\[0\]\.mistake must be one line of text/);
  for (const name of ["", "no dedupe", "1st", "a.b", "a:b", "_x", "wrong:x"]) {
    assert.match(problemsOf({ wrong: [entry({ name })] })[0] ?? "", /wrong\[0\]\.name must start with a letter/, JSON.stringify(name));
  }
});

test("a name or a theorem used twice is a problem", () => {
  const twice = problemsOf({ wrong: [entry(), entry({ theorem: "Wrong.other" })] });
  assert.deepEqual(twice, ['wrong.json: a name is used more than once: wrong[0].name "noDedupe", wrong[1].name "noDedupe"']);
  assert.match(problemsOf({ wrong: [entry(), entry({ name: "other" })] })[0] ?? "", /a theorem is used more than once/);
  assert.match(problemsOf({ wrong: [entry({ theorem: "Wrong.noDedupe" })] })[0] ?? "", /uses one Lean name as its implementation and its theorem/);
});

test("a wrong version must name a goal the manifest has", () => {
  assert.deepEqual(problemsOf({ wrong: [entry({ goal: 3 })] }), ["wrong.json: wrong[0].goal is 3, and factory.json has no goal 3"]);
  assert.deepEqual(problemsOf({ wrong: [entry({ goal: 3 })] }, null), []);
  withTempDir((dir) => {
    const component = copyFixture("bell", dir);
    writeFileSync(join(component, "wrong.json"), JSON.stringify({ wrong: [entry({ goal: 7 })] }));
    assert.deepEqual(readWrongVersions(component), { ok: false, problems: ["wrong.json: wrong[0].goal is 7, and factory.json has no goal 7"] });
  });
});

test("wrong versions are not handed out when factory.json cannot say which goals exist", () => {
  withTempDir((dir) => {
    const component = copyFixture("bell", dir);
    const broken = bellManifest();
    delete broken["goals"];
    writeFileSync(join(component, "factory.json"), JSON.stringify(broken));
    writeFileSync(join(component, "wrong.json"), JSON.stringify({ wrong: [entry()] }));
    assert.deepEqual(readWrongVersions(component), { ok: false, problems: ["wrong.json: its goal numbers cannot be checked while factory.json has problems"] });
    writeFileSync(join(component, "wrong.json"), JSON.stringify({ wrong: [] }));
    assert.deepEqual(readWrongVersions(component), { ok: true, value: { wrong: [] } });
  });
});

test("a repeated key in the file is refused", () => {
  const result = parseWrongVersions('{"wrong": [], "wrong": []}', [1]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.problems[0] ?? "", /^wrong\.json is not strict JSON: duplicate key "wrong"/);
});
