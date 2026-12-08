// The templates, as far as they can be held without Lean: the set is complete, no build tool
// takes a template for a source, and put together as a component they pass the text checks and
// give the search tool a model it can answer. That Lean accepts them is tests/lean/build.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run as checkSpec } from "../../bin/check-spec.ts";
import { run as evidence } from "../../bin/evidence.ts";
import { classifyPath } from "../../src/component/closed-world.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { readManifest, readModelFile, readWrongVersions } from "../../src/component/manifest.ts";
import { readEvidenceFile } from "../../src/evidence/evidence-file.ts";
import { TEMPLATE_DIR, TEMPLATE_README, TEMPLATES } from "../../src/scaffold/templates.ts";
import { classOfComponentFile } from "../../src/scan/file-class.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import { compareCodeUnits, listFiles } from "../../src/util/paths.ts";
import { assembleTemplates, KIT, TEMPLATE_COMPONENT, templateText, withTempWorkspace, WORKSPACE } from "./helpers.ts";

test("the folder holds one template per file a writer produces, a README, and nothing else", () => {
  const expected = [TEMPLATE_README, ...TEMPLATES.map((template) => template.path)].sort(compareCodeUnits);
  assert.deepEqual(listFiles(TEMPLATE_DIR, ""), expected);
  // Nothing hidden either: a .lake folder here would be a build somebody ran among the templates.
  assert.deepEqual(readdirSync(TEMPLATE_DIR).filter((name) => name.startsWith(".")), []);
  assert.equal(new Set(TEMPLATES.map((template) => template.path)).size, TEMPLATES.length);
});

test("every template is a file a writer may write: allowed in a component, and neither a record nor generated", () => {
  for (const template of TEMPLATES) {
    const known = classifyPath(template.path);
    assert.notEqual(known, null, template.path);
    assert.equal(known?.kind === "frozen" || known?.kind === "written", true, `${template.path} is ${known?.kind}`);
  }
  // The four files the person approves are the person's two and the two of the task `spec`.
  assert.deepEqual(TEMPLATES.filter((template) => classifyPath(template.path)?.kind === "frozen").map((template) => template.path), ["Spec.lean", "factory.json"]);
});

test("the README names every template, and says that nothing copies them", () => {
  const readme = templateText(TEMPLATE_README);
  for (const template of TEMPLATES) assert.equal(readme.includes(`| \`${template.path}\``), true, template.path);
  assert.equal(readme.includes("No tool copies them."), true);
});

test("no build tool takes a template for a source", () => {
  // tsc: the folder is excluded by name. A template's import of the kit only resolves from a component's tools/ folder.
  const tsconfig: unknown = JSON.parse(readFileSync(join(WORKSPACE, "tsconfig.json"), "utf8"));
  assert.equal((tsconfig as { exclude: string[] }).exclude.includes(".claude/factory/templates"), true);
  // Lake: no package starts at or above the templates inside the kit, so no lakefile can list them.
  for (const dir of [join(KIT, "templates"), TEMPLATE_DIR, KIT]) {
    for (const name of ["lakefile.toml", "lakefile.lean", "lean-toolchain", "lake-manifest.json"]) assert.equal(readdirSync(dir).includes(name), false, `${name} in ${dir}`);
  }
  // The test driver: it runs *.test.ts files only, and the templates hold none.
  assert.deepEqual(listFiles(TEMPLATE_DIR, "").filter((path) => path.endsWith(".test.ts")), []);
});

test("put together as a component, the templates pass check-spec and the layout of the closed world", async () => {
  await withTempWorkspace("factory-templates-", ({ componentsDir }) => {
    const dir = assembleTemplates(componentsDir);
    const outcome = checkSpec([TEMPLATE_COMPONENT, "--components-dir", componentsDir]);
    assert.equal(outcome.code, 0, outcome.stdout);
    assert.deepEqual(outcome.stdout.split("\n"), [
      "ok manifest factory.json: 2 goals, a bridge, 4 frozen paths",
      "ok spec Spec.lean: 2 goals, 3 sub-goals, 3 assumptions, 1 bounds",
      "ok sentences 2 goals and 3 assumptions agree with Spec.lean",
      "CHECK-SPEC pass",
      "",
    ]);
    const manifest = readManifest(dir);
    assert.equal(manifest.ok, true);
    if (!manifest.ok) return;
    assert.deepEqual(listComponentFiles(dir, manifest.value).problems, []);
    const wrong = readWrongVersions(dir);
    assert.equal(wrong.ok && wrong.value.wrong.length >= 1, true);
    // With requireWrongVersionPerGoal, the template shows one wrong version for every goal.
    assert.equal(manifest.value.requireWrongVersionPerGoal, true);
    if (wrong.ok) assert.deepEqual([...new Set(wrong.value.wrong.map((entry) => entry.goal))].sort(), manifest.value.goals.map((goal) => goal.id));
  });
});

test("the scan refuses nothing in a template, each read by its place", () => {
  const lean = TEMPLATES.filter((template) => template.path.endsWith(".lean"));
  assert.equal(lean.length, 8);
  for (const template of lean) {
    const fileClass = classOfComponentFile(template.path);
    assert.equal(fileClass, template.path === "Spec.lean" ? "frozen" : "written", template.path);
    assert.deepEqual(scanLean(templateText(template.path), fileClass), [], template.path);
  }
});

test("planted: the same scan refuses a template with an axiom, a sorry or a native_decide added", () => {
  const impl = templateText("Impl.lean");
  for (const [planted, rule] of [
    ["\naxiom trustMe : False\n", "axiom"],
    ["\ntheorem oops : 1 = 2 := by sorry\n", "sorry"],
    ["\ntheorem fast : 2 = 2 := by native_decide\n", "native"],
  ] as const) {
    const findings = scanLean(`${impl}${planted}`, "written");
    assert.equal(findings.some((finding) => finding.rule === rule), true, `${rule}: ${JSON.stringify(findings)}`);
  }
});

test("every Lean template opens with the one option the scan allows, and none holds another", () => {
  for (const template of TEMPLATES.filter((entry) => entry.path.endsWith(".lean"))) {
    const options = templateText(template.path)
      .split("\n")
      .filter((line) => line.includes("set_option"));
    assert.deepEqual(options, ["set_option autoImplicit false"], template.path);
  }
});

test("the search tool answers every question of the template model, and the certificates it writes pass the scan", async () => {
  await withTempWorkspace("factory-templates-", async ({ componentsDir }) => {
    const dir = assembleTemplates(componentsDir);
    const model = readModelFile(dir);
    assert.equal(model.ok && model.value !== null, true);
    if (!model.ok || model.value === null) return;

    const outcome = await evidence([TEMPLATE_COMPONENT, "--components-dir", componentsDir]);
    assert.equal(outcome.code, 0, `${outcome.stdout}${outcome.stderr}`);
    const record = readEvidenceFile(dir);
    assert.equal(record.ok && record.value !== null, true);
    if (!record.ok || record.value === null) return;
    const answers = record.value.answers;
    assert.equal(answers.length, model.value.questions.length * (1 + model.value.switches.length));

    for (const answer of answers) {
      assert.deepEqual(scanLean(readFileSync(join(dir, answer.certificate), "utf8"), classOfComponentFile(answer.certificate)), [], answer.certificate);
    }

    // What the README says about the placeholder model: one switch changes an answer, and
    // `genuine` holds up none. These are the tool's claims; Lean checks them in tests/lean/build.
    const answerOf = (question: string, without: string | null): string | undefined => answers.find((answer) => answer.question === question && answer.without === without)?.answer;
    const holdsUp = (id: string): string[] => model.value?.questions.filter((question) => answerOf(question.id, id) !== answerOf(question.id, null)).map((question) => question.id) ?? [];
    assert.deepEqual(
      model.value.switches.map((entry) => [entry.id, holdsUp(entry.id)]),
      [
        ["dedupe", ["Q1"]],
        ["pressOnly", ["Q2"]],
        ["genuine", []],
      ],
    );
    assert.equal(templateText(TEMPLATE_README).includes("the assumption `genuine` holds up no answer"), true);
  });
});

test("the model template reaches the kit by the path a component's tools/ folder has", () => {
  assert.equal(templateText("tools/model.ts").includes('from "../../../.claude/factory/src/evidence/model.ts";'), true);
});
