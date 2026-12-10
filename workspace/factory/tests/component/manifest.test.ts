import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseManifest, readManifest, REQUIRED_FROZEN } from "../../src/component/manifest.ts";
import { assertClearLines, bellManifest, FIXTURES, withTempDir } from "./helpers.ts";

/** The problems of the bell manifest after `change`, read as if from a folder named "bell". */
function problemsAfter(change: (manifest: Record<string, unknown>) => void): string[] {
  const manifest = bellManifest();
  change(manifest);
  const result = parseManifest(JSON.stringify(manifest), "bell");
  return result.ok ? [] : result.problems;
}

function goalsOf(manifest: Record<string, unknown>): Record<string, unknown>[] {
  return manifest["goals"] as Record<string, unknown>[];
}

test("the fixture manifest reads as the typed value", () => {
  const result = readManifest(join(FIXTURES, "bell"));
  assert.deepEqual(result, { ok: true, value: bellManifest() });
  assert.deepEqual(problemsAfter(() => {}), []);
});

test("a manifest without a bridge is fine", () => {
  assert.deepEqual(problemsAfter((m) => { m["bridge"] = null; }), []);
});

test("an unknown key is a problem, at the top and inside a goal", () => {
  assert.deepEqual(problemsAfter((m) => { m["notes"] = "x"; }), ["factory.json: notes is an unknown key"]);
  assert.deepEqual(problemsAfter((m) => { (goalsOf(m)[1] as Record<string, unknown>)["weight"] = 3; }), ["factory.json: goals[1].weight is an unknown key"]);
  assert.deepEqual(problemsAfter((m) => { (m["top"] as Record<string, unknown>)["extra"] = 1; }), ["factory.json: top.extra is an unknown key"]);
});

test("a missing key is a problem: nothing has a default", () => {
  for (const key of Object.keys(bellManifest())) {
    assert.deepEqual(problemsAfter((m) => { delete m[key]; }), [`factory.json: ${key} is missing`], key);
  }
  assert.deepEqual(problemsAfter((m) => { delete goalsOf(m)[0]?.["theorem"]; }), ["factory.json: goals[0].theorem is missing"]);
});

test("a value of the wrong type is a problem", () => {
  assert.match(problemsAfter((m) => { m["factory"] = 2; })[0] ?? "", /^factory\.json: factory must be 1, found 2$/);
  assert.match(problemsAfter((m) => { m["factory"] = "1"; })[0] ?? "", /factory must be 1, found "1"/);
  assert.match(problemsAfter((m) => { m["requireWrongVersionPerGoal"] = "true"; })[0] ?? "", /requireWrongVersionPerGoal must be true or false/);
  assert.match(problemsAfter((m) => { m["goals"] = {}; })[0] ?? "", /goals must be a list/);
  assert.match(problemsAfter((m) => { m["top"] = "Spec.Goals"; })[0] ?? "", /top must be an object/);
  assert.match(problemsAfter((m) => { m["bridge"] = false; })[0] ?? "", /bridge must be an object/);
  assert.match(problemsAfter((m) => { m["frozen"] = "Spec.lean"; })[0] ?? "", /frozen must be a list/);
  assert.match(problemsAfter((m) => { m["implementation"] = 7; })[0] ?? "", /implementation must be a string/);
  assert.equal(parseManifest("[]", "bell").ok, false);
  assert.equal(parseManifest("null", "bell").ok, false);
});

test("a malformed Lean name is a problem", () => {
  const malformed = ["", "Spec.Goal 1", "Spec..Goal1", ".Spec", "Spec.", "1Spec.Goal", "Spec.1", "Spec.Goal-1", "Spec.Goal1;", "Spec/Goal1", "Spec._", `Spec.${String.fromCharCode(0xab)}x${String.fromCharCode(0xbb)}`, `Sp${String.fromCharCode(0xe9)}c.Goal1`, "Spec.Goal1\n"];
  for (const name of malformed) {
    const problems = problemsAfter((m) => { goalsOf(m)[0]!["statement"] = name; });
    assert.equal(problems.length, 1, JSON.stringify(name));
    assert.match(problems[0] ?? "", /^factory\.json: goals\[0\]\.statement must be a Lean name/, JSON.stringify(name));
  }
  for (const name of ["Spec.Goal1'", "_root.x", "A.b_c.D'", "x"]) {
    assert.deepEqual(problemsAfter((m) => { m["implementation"] = name; }), [], name);
  }
});

test("goal ids must run 1, 2, 3 in order", () => {
  assert.deepEqual(problemsAfter((m) => { goalsOf(m)[1]!["id"] = 3; }), ["factory.json: goals[1].id must be 2 (goal ids run 1, 2, 3 in order), found 3"]);
  assert.equal(problemsAfter((m) => { goalsOf(m)[0]!["id"] = 2; goalsOf(m)[1]!["id"] = 1; }).length, 2);
  assert.equal(problemsAfter((m) => { goalsOf(m)[0]!["id"] = 0; }).length, 1);
  assert.equal(problemsAfter((m) => { goalsOf(m)[0]!["id"] = "1"; }).length, 1);
  assert.equal(problemsAfter((m) => { goalsOf(m)[1]!["id"] = 1; }).length, 1);
  assert.equal(problemsAfter((m) => { goalsOf(m)[1]!["id"] = 2.5; }).length, 1);
});

test("a manifest with no goals is refused: its gate would be green and say nothing", () => {
  assert.deepEqual(problemsAfter((m) => { m["goals"] = []; }), ["factory.json: goals must list at least one goal"]);
});

test("one Lean name cannot fill two places", () => {
  assert.deepEqual(problemsAfter((m) => { goalsOf(m)[1]!["statement"] = "Spec.Goal1"; }), [
    'factory.json: a Lean name is used more than once: goals[0].statement "Spec.Goal1", goals[1].statement "Spec.Goal1"',
  ]);
  assert.equal(problemsAfter((m) => { goalsOf(m)[1]!["theorem"] = "Verdict.goal1"; }).length, 1);
  assert.equal(problemsAfter((m) => { (m["top"] as Record<string, unknown>)["theorem"] = "Verdict.goal1"; }).length, 1);
  assert.equal(problemsAfter((m) => { (m["bridge"] as Record<string, unknown>)["statement"] = "Spec.Goals"; }).length, 1);
  assert.equal(problemsAfter((m) => { m["implementation"] = "Spec.Handler"; }).length, 1);
});

test("the frozen list must hold the four goal files", () => {
  for (const required of REQUIRED_FROZEN) {
    assert.deepEqual(problemsAfter((m) => { m["frozen"] = REQUIRED_FROZEN.filter((path) => path !== required); }), [`factory.json: frozen must list ${required}`], required);
  }
  assert.equal(problemsAfter((m) => { m["frozen"] = []; }).length, 4);
});

test("the frozen list may add files a writer wrote, and nothing else", () => {
  assert.deepEqual(problemsAfter((m) => { m["frozen"] = [...REQUIRED_FROZEN, "model.json", "Model.lean", "connect/table.json", "tools/model.ts"]; }), []);
  for (const path of ["lakefile.toml", "frozen.sha256", "approval.json", "readback.json", "evidence.json", "REPORT.md", "Table.lean", "Certs/Q1_all.lean", "notes.txt", "Extra.lean", "spec.lean"]) {
    const problems = problemsAfter((m) => { m["frozen"] = [...REQUIRED_FROZEN, path]; });
    assert.equal(problems.length, 1, path);
    assert.match(problems[0] ?? "", /which is not a file a component can freeze$/, path);
  }
});

test("an unsafe or repeated frozen path is a problem", () => {
  for (const path of ["../Spec.lean", "/etc/passwd", "a//b", "./Spec.lean", ".hidden", "Spec.lean ", "-x", "a\\b", ""]) {
    const problems = problemsAfter((m) => { m["frozen"] = [...REQUIRED_FROZEN, path]; });
    assert.equal(problems.length, 1, JSON.stringify(path));
    assert.match(problems[0] ?? "", /is not a plain relative path/, JSON.stringify(path));
  }
  assert.match(problemsAfter((m) => { m["frozen"] = [...REQUIRED_FROZEN, "goals.md"]; })[0] ?? "", /a frozen path is used more than once/);
  assert.match(problemsAfter((m) => { m["frozen"] = [...REQUIRED_FROZEN, 7]; })[0] ?? "", /frozen\[4\] must be a string/);
});

test("the component must be a component name and the folder's own name", () => {
  assert.deepEqual(problemsAfter((m) => { m["component"] = "alarm"; }), ['factory.json: component is "alarm" but the folder is "bell"']);
  assert.match(problemsAfter((m) => { m["component"] = "Bell"; })[0] ?? "", /component must be a component name/);
  assert.match(problemsAfter((m) => { m["component"] = "../bell"; })[0] ?? "", /component must be a component name/);
  // With no folder to compare against, only the form is checked.
  const manifest = bellManifest();
  manifest["component"] = "alarm";
  assert.equal(parseManifest(JSON.stringify(manifest), null).ok, true);
});

test("a copied manifest does not pass in another component's folder", () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, "alarm"));
    writeFileSync(join(dir, "alarm", "factory.json"), JSON.stringify(bellManifest()));
    const result = readManifest(join(dir, "alarm"));
    assert.deepEqual(result, { ok: false, problems: ['factory.json: component is "bell" but the folder is "alarm"'] });
  });
});

test("a key written twice in the file is refused", () => {
  const text = JSON.stringify(bellManifest()).replace('"requireWrongVersionPerGoal":true', '"requireWrongVersionPerGoal":true,"requireWrongVersionPerGoal":false');
  const result = parseManifest(text, "bell");
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.problems[0] ?? "", /^factory\.json is not strict JSON: duplicate key "requireWrongVersionPerGoal"/);
});

test('a "__proto__" key is one more unknown key, and a found value is shown in printable ASCII', () => {
  const text = JSON.stringify(bellManifest()).replace('{"factory":1', '{"__proto__":{"component":"evil"},"factory":1');
  assert.deepEqual(parseManifest(text, "bell"), { ok: false, problems: ["factory.json: __proto__ is an unknown key"] });
  const odd = problemsAfter((m) => { m["implementation"] = `Impl.h${String.fromCodePoint(0x202e)}reldna`; });
  assert.deepEqual(odd, ['factory.json: implementation must be a Lean name (identifiers of letters, digits, underscore and prime, joined by dots), found "Impl.h\\u{202e}reldna"']);
});

test("every fault is reported, each as one clear line", () => {
  const problems = problemsAfter((m) => {
    m["factory"] = 3;
    m["extra"] = true;
    goalsOf(m)[0]!["statement"] = "not a name";
    m["frozen"] = ["goals.md"];
    delete m["implementation"];
  });
  assert.equal(problems.length, 7);
  assertClearLines(problems);
  for (const problem of problems) assert.match(problem, /^factory\.json: /);
});

test("a missing, linked or unreadable factory.json is a problem", () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, "bell"));
    assert.deepEqual(readManifest(join(dir, "bell")), { ok: false, problems: ["factory.json is missing"] });
    writeFileSync(join(dir, "real.json"), JSON.stringify(bellManifest()));
    symlinkSync(join(dir, "real.json"), join(dir, "bell", "factory.json"));
    assert.deepEqual(readManifest(join(dir, "bell")), { ok: false, problems: ["factory.json is a symlink"] });
  });
  withTempDir((dir) => {
    mkdirSync(join(dir, "bell", "factory.json"), { recursive: true });
    assert.deepEqual(readManifest(join(dir, "bell")), { ok: false, problems: ["factory.json is not a regular file"] });
  });
  withTempDir((dir) => {
    mkdirSync(join(dir, "bell"));
    writeFileSync(join(dir, "bell", "factory.json"), Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
    assert.deepEqual(readManifest(join(dir, "bell")), { ok: false, problems: ["factory.json is not valid UTF-8"] });
    writeFileSync(join(dir, "bell", "factory.json"), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(JSON.stringify(bellManifest()))]));
    assert.deepEqual(readManifest(join(dir, "bell")), { ok: false, problems: ["factory.json starts with a byte-order mark"] });
  });
});
