// The promise under test: the reader never sees the person's wording. Each test builds a
// component, runs `read-back.ts bundle`, and looks at what the reader would be given.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bundleFolder, bundleSpecOf } from "../../src/readback/bundle.ts";
import { findLeaks } from "../../src/readback/leak.ts";
import { stripComments } from "../../src/scan/strip-comments.ts";
import { assertEveryRefusalNamesWhoIsNext, assertNoComponentPath, edit, GOAL_1, GOAL_2, makeBell, PROMISE_1, PROMISE_2, read, readBack, SPEC_LEAN, withWorkspace, write, type Workspace } from "./helpers.ts";

const SENTENCES = [GOAL_1, GOAL_2, PROMISE_1, PROMISE_2];
const KEYWORD = /\b(?:Goal [0-9]+|Sub-goal [0-9]+|Assumption|Bound):/;

function folderOf(workspace: Workspace, component = "bell"): string {
  return bundleFolder(component, { FACTORY_TRANSIENT_DIR: workspace.transient });
}

/** Fails if the text holds a sentence, word for word or with case, spacing and punctuation ignored, or a keyword. */
function assertNoWording(text: string): void {
  const squeezed = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const sentence of SENTENCES) {
    assert.equal(text.includes(sentence), false, `the bundle holds: ${sentence}`);
    assert.equal(squeezed.includes(sentence.toLowerCase().replace(/[^a-z0-9]/g, "")), false, `the bundle holds, squeezed: ${sentence}`);
  }
  assert.equal(KEYWORD.test(text), false, "the bundle holds a keyword");
}

function assertNoBundle(workspace: Workspace): void {
  const folder = folderOf(workspace);
  assert.deepEqual(existsSync(folder) ? readdirSync(folder) : [], [], "a refused bundle left files for a reader to find");
}

test("the bundle is Spec.lean without its comments, and a README, and nothing else", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 0, outcome.stdout + outcome.stderr);
    const folder = folderOf(workspace);
    assert.deepEqual(readdirSync(folder).sort(), ["README.md", "Spec.lean"]);

    const bundle = read(folder, "Spec.lean");
    assertNoWording(bundle);
    assert.equal(bundle, stripComments(read(dir, "Spec.lean")));
    // Every line of code stays on its line, so a reader's line number is a line of Spec.lean.
    const original = SPEC_LEAN.split("\n");
    const stripped = bundle.split("\n");
    assert.equal(stripped.length, original.length);
    assert.equal(stripped[35], "  ∀ w : World, h.ringsFrom h.init w.calls ≤ 1");
    assert.equal(original[35], stripped[35]);
    assert.equal(stripped[22], "  | c :: cs => (if (h.step s c).2 = true then 1 else 0) + h.ringsFrom (h.step s c).1 cs");
    assert.equal(bundle.includes("--"), false);
    assert.equal(bundle.includes("/-"), false);

    assert.match(outcome.stdout, /^BUNDLE bell: 2 goals to read back\./m);
    assert.equal(outcome.stdout.includes(`Bundle: ${join(folder, "Spec.lean")}`), true);
    assertNoComponentPath(outcome, workspace);
  });
});

test("the README tells the reader what to answer and holds none of the person's words", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    const readme = read(folderOf(workspace), "README.md");
    assertNoWording(readme);
    assert.match(readme, /^# Reader bundle: bell$/m);
    assert.match(readme, /for `Goal1` to `Goal2` in order/);
    for (const part of ["Goal <N>", "Guarantees:", "Does not say:", "Empty:", "`Gaps:`"]) assert.equal(readme.includes(part), true, part);
    assert.equal(readme.includes("imports"), false);
  });
});

test("the README names what Spec.lean imports, because those files are not in the bundle", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "Spec.lean", `import Factory.Basic\n${SPEC_LEAN}`);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    assert.match(read(folderOf(workspace), "README.md"), /`Spec\.lean` imports `Factory\.Basic`\. Those files are not in this folder/);
  });
});

test("a sentence hidden in a nested comment, a line comment or a module doc is removed", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    edit(dir, "Spec.lean", "namespace Spec\n", `namespace Spec\n/- outer /- ${GOAL_1} -/ still the outer comment: ${PROMISE_2} -/\n-- ${GOAL_2}\n/-! ${PROMISE_1} -/\n`);
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 0, outcome.stdout);
    const bundle = read(folderOf(workspace), "Spec.lean");
    assertNoWording(bundle);
    assert.equal(bundle.includes("still the outer comment"), false);
    assert.equal(bundle.split("\n").length, read(dir, "Spec.lean").split("\n").length);
  });
});

test("a sentence inside a string literal stays in the Lean, so the bundle is refused and the writer removes it", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    edit(dir, "Spec.lean", "end Spec\n", `def note : String := "${GOAL_1}"\n\nend Spec\n`);
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 1);
    assert.match(outcome.stdout, /^REFUSED bundle Spec\.lean line 46 still holds the sentence of goals\.md line 1 once its comments are removed \(in a string literal or a name\); next: the writer takes those words out of the Lean on line 46 of Spec\.lean/m);
    assert.match(outcome.stdout, /^NO BUNDLE bell: the reader is given nothing$/m);
    assertEveryRefusalNamesWhoIsNext(outcome);
    // The bundle of the earlier, clean Spec.lean is gone too: a reader finds nothing rather than something old.
    assertNoBundle(workspace);
    // The refusal names where the sentence is and never repeats it.
    assert.equal(outcome.stdout.includes(GOAL_1), false);
  });
});

test("a sentence spelled as a name is refused: guillemets, camel case, string pieces", () => {
  const plants = [
    `theorem «${PROMISE_2}» : True := trivial\n`,
    "def theBellNeverRingsIfTheButtonWasNeverPressed : Nat := 0\n",
    'def note : String := "The bell never rings " ++\n  "if the button was never pressed."\n',
  ];
  for (const plant of plants) {
    withWorkspace((workspace) => {
      const dir = makeBell(workspace);
      edit(dir, "Spec.lean", "end Spec\n", `${plant}\nend Spec\n`);
      const outcome = readBack(workspace, "bundle", "bell");
      assert.equal(outcome.code, 1, plant);
      assertEveryRefusalNamesWhoIsNext(outcome);
      assertNoBundle(workspace);
    });
  }
});

test("each of the four keywords outside a comment is refused", () => {
  for (const keyword of ["Goal 1:", "Sub-goal 2:", "Assumption:", "Bound:"]) {
    withWorkspace((workspace) => {
      const dir = makeBell(workspace);
      edit(dir, "Spec.lean", "end Spec\n", `def label : String := "${keyword} see the notes"\n\nend Spec\n`);
      const outcome = readBack(workspace, "bundle", "bell");
      assert.equal(outcome.code, 1, keyword);
      assert.equal(outcome.stdout.includes(`still holds the keyword "${keyword}"`), true, outcome.stdout);
      assertEveryRefusalNamesWhoIsNext(outcome);
      assertNoBundle(workspace);
    });
  }
});

test("the check has teeth: a stripper that left the comments in would be caught on the same file", () => {
  // The planted wrong version of stripComments is the identity function.
  const leaks = findLeaks(SPEC_LEAN, SENTENCES.map((sentence, index) => ({ source: `sentence ${index + 1}`, sentence })));
  assert.deepEqual(
    leaks.map((leak) => `${leak.line} ${leak.kind} ${leak.source}`),
    ["27 keyword Assumption:", "27 sentence sentence 3", "31 keyword Assumption:", "31 sentence sentence 4", "34 keyword Goal 1:", "34 sentence sentence 1", "38 keyword Goal 2:", "38 sentence sentence 2"],
  );
  assert.deepEqual(findLeaks(bundleSpecOf(SPEC_LEAN), SENTENCES.map((sentence) => ({ source: "s", sentence }))), []);
});

test("a Spec.lean whose comments cannot be told from its code gets no bundle", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "Spec.lean", `${SPEC_LEAN}/- a comment that never ends\n`);
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 1);
    assert.match(outcome.stdout, /^REFUSED bundle Spec\.lean line 47 cannot be split into code and comment: .*; next: the writer rewrites that line of Spec\.lean$/m);
    assertNoBundle(workspace);
  });
});

test("without the person's sentences there is nothing to hold the bundle against, so it is refused", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "goals.md", `# Goals\n1. ${GOAL_1}\n2. ${GOAL_2}\n`);
    const heading = readBack(workspace, "bundle", "bell");
    assert.equal(heading.code, 1);
    assert.match(heading.stdout, /^REFUSED bundle goals\.md line 1 is not a goal line/m);
    assertEveryRefusalNamesWhoIsNext(heading);
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "world.md", "");
    edit(dir, "Spec.lean", `  /-- Assumption: ${PROMISE_1} -/\n`, "");
    edit(dir, "Spec.lean", `  /-- Assumption: ${PROMISE_2} -/\n`, "");
    // An empty world.md is a world with no promise, which is allowed.
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
  });
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    write(dir, "world.md", `${PROMISE_1}\n`);
    assert.equal(readBack(workspace, "bundle", "bell").code, 1);
    assertNoBundle(workspace);
  });
});

test("the bundle folder holds only what this run wrote", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    const folder = folderOf(workspace);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "goals.md"), `1. ${GOAL_1}\n`);
    writeFileSync(join(folder, "old-reading.txt"), "an earlier reader's answer\n");
    assert.equal(readBack(workspace, "bundle", "bell").code, 0);
    assert.deepEqual(readdirSync(folder).sort(), ["README.md", "Spec.lean"]);
  });
});

test("a bundle folder that is a link, or holds a folder, is not written through and not emptied", () => {
  withWorkspace((workspace) => {
    const dir = makeBell(workspace);
    // The planted link points at the component itself: a careless clean-up would delete the goals.
    mkdirSync(join(workspace.transient, "readback"), { recursive: true });
    symlinkSync(dir, folderOf(workspace));
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 2);
    assert.match(outcome.stderr, /^read-back: the bundle folder is not a real folder/);
    assert.deepEqual(readdirSync(dir).sort(), ["Spec.lean", "factory.json", "goals.md", "lakefile.toml", "world.md"]);
    assert.equal(read(dir, "Spec.lean"), SPEC_LEAN);
  });
  withWorkspace((workspace) => {
    makeBell(workspace);
    mkdirSync(join(folderOf(workspace), "notes"), { recursive: true });
    const outcome = readBack(workspace, "bundle", "bell");
    assert.equal(outcome.code, 2);
    assert.match(outcome.stderr, /holds a folder this tool did not write/);
  });
});

test("usage errors and unknown components exit 2", () => {
  withWorkspace((workspace) => {
    makeBell(workspace);
    assert.equal(readBack(workspace, "bundle").code, 2);
    assert.equal(readBack(workspace, "bundle", "bell", "extra").code, 2);
    assert.equal(readBack(workspace, "bundle", "bell", "--unknown").code, 2);
    assert.equal(readBack(workspace, "pack", "bell").code, 2);
    const missing = readBack(workspace, "bundle", "ghost");
    assert.equal(missing.code, 2);
    assert.equal(missing.stderr, "read-back: no such component: ghost\n");
    assert.equal(readBack(workspace, "bundle", "../bell").code, 2);
  });
});
