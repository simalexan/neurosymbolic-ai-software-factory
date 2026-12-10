// new-component.ts: what a component starts with, what the tool refuses, and that the folder it
// leaves is one the other tools can read and rightly refuse until the writer has done their part.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run as checkSpec } from "../../bin/check-spec.ts";
import { nextSteps, parseArgs, run, USAGE } from "../../bin/new-component.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { NEXT_PATTERN } from "../../src/readback/direction.ts";
import { createComponent, STARTER_FILES } from "../../src/scaffold/starter.ts";
import { TEMPLATE_DIR, TEMPLATE_DIR_SHOWN, TEMPLATE_README } from "../../src/scaffold/templates.ts";
import { parseGoalsMd, parseWorldMd } from "../../src/spec/sentences.ts";
import { withTempWorkspace } from "./helpers.ts";

test("the command line: one name and where the components are; anything else is a usage error", () => {
  assert.deepEqual(parseArgs(["turnstile"]), { name: "turnstile", componentsDir: undefined });
  assert.deepEqual(parseArgs(["--components-dir", "/x", "turnstile"]), { name: "turnstile", componentsDir: "/x" });
  for (const argv of [[], ["a", "b"], ["a", "--force"], ["a", "--components-dir"], ["a", "--components-dir", ""], ["--components-dir", "/x", "--components-dir", "/y", "a"], ["--components-dir", "/x"]]) {
    assert.equal(parseArgs(argv), null, argv.join(" "));
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE });
  }
});

test("a new component holds the person's two files, both empty, and nothing else", async () => {
  await withTempWorkspace("factory-new-", ({ root, componentsDir }) => {
    const outcome = run(["turnstile", "--components-dir", componentsDir]);
    assert.equal(outcome.code, 0);
    assert.equal(outcome.stderr, "");
    assert.deepEqual(outcome.stdout.split("\n"), [
      "ok created turnstile/goals.md, empty: the goals in the person's words, one line each: `N. <sentence>`",
      "ok created turnstile/world.md, empty: what the outside world promises, one line each: `- <sentence>`",
      nextSteps("turnstile"),
      "",
    ]);
    const dir = join(componentsDir, "turnstile");
    assert.deepEqual(readdirSync(dir).sort(), ["goals.md", "world.md"]);
    for (const file of STARTER_FILES) assert.equal(readFileSync(join(dir, file.path), "utf8"), "", file.path);
    // The same bytes wherever the folder is: the output names no place on this machine.
    assert.equal(outcome.stdout.includes(root), false);
    assert.deepEqual(readdirSync(componentsDir), ["turnstile"]);
  });
});

test("the closing line says who acts next and where the shapes are, and that place exists", () => {
  const line = nextSteps("turnstile");
  assert.match(line, /^NEW turnstile: /);
  assert.equal(line.includes("\n"), false);
  assert.equal(line.includes("/goals turnstile"), true);
  assert.equal(line.includes("/spec turnstile"), true);
  assert.equal(line.endsWith(`${TEMPLATE_DIR_SHOWN}/${TEMPLATE_README}`), true);
  assert.equal(existsSync(join(TEMPLATE_DIR, TEMPLATE_README)), true);
  // The shown path is the real one, seen from the workspace root.
  assert.equal(TEMPLATE_DIR.replaceAll("\\", "/").endsWith(`/${TEMPLATE_DIR_SHOWN}`), true);
});

test("the starter is a folder the closed world allows, and both files read as the person's files with nothing in them yet", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    assert.equal(run(["turnstile", "--components-dir", componentsDir]).code, 0);
    const dir = join(componentsDir, "turnstile");
    const listed = listComponentFiles(dir, { frozen: [] });
    assert.deepEqual(listed.problems, []);
    assert.deepEqual(listed.files.map((file) => file.path), ["goals.md", "world.md"]);
    // An empty world.md is a world that promises nothing. An empty goals.md has no goal, which check-spec reports below.
    assert.deepEqual(parseWorldMd(readFileSync(join(dir, "world.md"), "utf8")), { promises: [], problems: [] });
    assert.deepEqual(parseGoalsMd(readFileSync(join(dir, "goals.md"), "utf8")).goals, []);
  });
});

test("check-spec refuses the starter and names each thing that is missing", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    assert.equal(run(["turnstile", "--components-dir", componentsDir]).code, 0);
    const outcome = checkSpec(["turnstile", "--components-dir", componentsDir]);
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.split("\n"), ["FAIL manifest factory.json is missing", "FAIL spec Spec.lean is missing", "FAIL sentences goals.md no goal line found", "CHECK-SPEC fail (3 problems)", ""]);
  });
});

test("something is there already: refused with exit 1, nothing changed, and the line says who acts next", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    // A component somebody is working on.
    mkdirSync(join(componentsDir, "bell"));
    writeFileSync(join(componentsDir, "bell", "goals.md"), "1. The bell rings.\n");
    // A file, and a link that leads nowhere, at the place a component would take.
    writeFileSync(join(componentsDir, "lamp"), "not a folder\n");
    symlinkSync(join(componentsDir, "nowhere"), join(componentsDir, "gate"));
    for (const name of ["bell", "lamp", "gate"]) {
      const outcome = run([name, "--components-dir", componentsDir]);
      assert.equal(outcome.code, 1, name);
      assert.equal(outcome.stderr, "");
      assert.equal(outcome.stdout, `REFUSED ${name}: ${name} is there already; nothing was changed; next: the person picks another name, or goes on with the component that is there\n`);
      assert.deepEqual(createComponent(componentsDir, name), { ok: false, code: 1, problem: `${name} is there already; nothing was changed` });
    }
    assert.deepEqual(readdirSync(join(componentsDir, "bell")), ["goals.md"]);
    assert.equal(readFileSync(join(componentsDir, "bell", "goals.md"), "utf8"), "1. The bell rings.\n");
    assert.equal(readFileSync(join(componentsDir, "lamp"), "utf8"), "not a folder\n");
    assert.equal(existsSync(join(componentsDir, "nowhere")), false);
  });
});

test("a refusal names who acts next, in the form the read-back and freeze tools use", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    assert.equal(run(["bell", "--components-dir", componentsDir]).code, 0);
    const refused = run(["bell", "--components-dir", componentsDir]).stdout;
    assert.match(refused, /^REFUSED bell: /);
    assert.match(refused, NEXT_PATTERN);
  });
});

test("planted: a name that is no component name is refused before anything is made", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    for (const name of ["Bell", "a_b", "a--b", "bell-", "../bell", "a/b", ".hidden", "a b", "x".repeat(65)]) {
      const outcome = run([name, "--components-dir", componentsDir]);
      assert.equal(outcome.code, 2, name);
      assert.equal(outcome.stdout, "");
      assert.match(outcome.stderr, /^new-component: not a component name: /);
      assert.equal(outcome.stderr.trimEnd().includes("\n"), false);
    }
    // A leading dash reads as an option.
    assert.deepEqual(run(["-bell", "--components-dir", componentsDir]), { code: 2, stdout: "", stderr: USAGE });
    assert.deepEqual(readdirSync(componentsDir), []);
  });
});

test("planted: a components folder that does not exist is not made on the way", async () => {
  await withTempWorkspace("factory-new-", ({ root }) => {
    const missing = join(root, "componets");
    assert.deepEqual(run(["bell", "--components-dir", missing]), { code: 2, stdout: "", stderr: "new-component: the folder given to --components-dir does not exist\n" });
    assert.equal(existsSync(missing), false);
  });
});

test("planted: the library makes the component's folder and no folder above it", async () => {
  await withTempWorkspace("factory-new-", ({ root }) => {
    const missing = join(root, "not", "there");
    assert.deepEqual(createComponent(missing, "bell"), { ok: false, code: 2, problem: "the folder bell could not be made in the components folder" });
    assert.equal(existsSync(join(root, "not")), false);
  });
});

test("the longest component name still makes a folder", async () => {
  await withTempWorkspace("factory-new-", ({ componentsDir }) => {
    const name = "x".repeat(64);
    assert.equal(run([name, "--components-dir", componentsDir]).code, 0);
    assert.deepEqual(readdirSync(join(componentsDir, name)).sort(), ["goals.md", "world.md"]);
  });
});
