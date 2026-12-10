// Step 14 as a listing: each assumption with the contract test files that name it.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { contractCoverage, listContractTests } from "../../src/connect/contracts.ts";
import { readSpec } from "../../src/spec/read-spec.ts";
import { assertClearLines, copyFixture, withTempDir, writeFiles } from "../component/helpers.ts";

const WIRE = "the wire delivers calls in any order and any number of times.";
const GENUINE = "a press arrives only if the button was really pressed.";
const ATOMIC = "one call reads and writes the memory in a single step, and calls never overlap.";

/** A copy of the bell fixture with the given contract test files, and its coverage. */
function coverageOf(files: Readonly<Record<string, string>>, body: (coverage: ReturnType<typeof contractCoverage>, dir: string) => void): void {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    writeFiles(dir, files);
    const spec = readSpec(dir);
    assert.ok(spec.ok);
    const coverage = contractCoverage(dir, spec.value.assumptions);
    assertClearLines(coverage.problems, root);
    body(coverage, dir);
  });
}

test("with no connect/contracts folder every assumption is listed without a test, and that is not ok", () => {
  coverageOf({}, (coverage) => {
    assert.deepEqual(
      coverage.assumptions.map((entry) => [entry.declaration, entry.sentence, entry.tests]),
      [
        ["Spec.Handler.step", ATOMIC, []],
        ["Spec.World.calls", WIRE, []],
        ["Spec.World.genuine", GENUINE, []],
      ],
    );
    assert.deepEqual(coverage.problems, []);
    assert.equal(coverage.testCount, 0);
    assert.equal(coverage.ok, false);
  });
});

test("a test file is matched by its first line, word for word; several files may name one assumption", () => {
  coverageOf(
    {
      "connect/contracts/wire-repeats.test.ts": `// Assumption: ${WIRE}\nimport { test } from "node:test";\n`,
      "connect/contracts/wire-reorders.test.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/genuine.test.ts": `// Assumption: ${GENUINE}`,
      "connect/contracts/atomic.test.ts": `// Assumption: ${ATOMIC}\n`,
    },
    (coverage) => {
      assert.deepEqual(
        coverage.assumptions.map((entry) => entry.tests),
        [["connect/contracts/atomic.test.ts"], ["connect/contracts/wire-reorders.test.ts", "connect/contracts/wire-repeats.test.ts"], ["connect/contracts/genuine.test.ts"]],
      );
      assert.deepEqual(coverage.problems, []);
      assert.equal(coverage.testCount, 4);
      assert.equal(coverage.ok, true);
    },
  );
});

test("a sentence that differs by one character, a case or a space is not the assumption", () => {
  for (const sentence of [WIRE.slice(0, -1), WIRE.toUpperCase(), ` ${WIRE}`, `${WIRE} `, WIRE.replace("any order", "any  order")]) {
    coverageOf({ "connect/contracts/wire.test.ts": `// Assumption: ${sentence}\n` }, (coverage) => {
      assert.deepEqual(coverage.problems, ['connect/contracts/wire.test.ts: its first line names a sentence that is not an "Assumption:" line of Spec.lean'], JSON.stringify(sentence));
      assert.deepEqual(coverage.assumptions.map((entry) => entry.tests), [[], [], []], JSON.stringify(sentence));
      assert.equal(coverage.testCount, 0);
      assert.equal(coverage.ok, false);
    });
  }
});

test("a first line of another form names no assumption", () => {
  for (const firstLine of ["", `//Assumption: ${WIRE}`, `// assumption: ${WIRE}`, `/* Assumption: ${WIRE} */`, `\n// Assumption: ${WIRE}`, `import x from "y"; // Assumption: ${WIRE}`]) {
    coverageOf({ "connect/contracts/wire.test.ts": `${firstLine}\n` }, (coverage) => {
      assert.deepEqual(coverage.problems, ['connect/contracts/wire.test.ts: the first line is not "// Assumption: <sentence>"'], JSON.stringify(firstLine));
      assert.equal(coverage.ok, false);
    });
  }
  coverageOf({ "connect/contracts/wire.test.ts": `// Assumption: ${WIRE}\r\nmore\r\n` }, (coverage) => {
    assert.deepEqual(coverage.problems, ["connect/contracts/wire.test.ts: the first line ends with a carriage return (line ends must be LF)"]);
  });
});

test("the sentence must be on the first line: naming it lower down covers nothing", () => {
  coverageOf({ "connect/contracts/wire.test.ts": `// A test.\n// Assumption: ${WIRE}\n` }, (coverage) => {
    assert.deepEqual(coverage.assumptions[1]?.tests, []);
    assert.equal(coverage.ok, false);
  });
});

test("anything in the folder that is not a contract test file is reported, and never counted", () => {
  coverageOf(
    {
      "connect/contracts/helper.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/notes.md": "x",
      "connect/contracts/a b.test.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/sub/wire.test.ts": `// Assumption: ${WIRE}\n`,
      "connect/contracts/.hidden.test.ts": "ignored like every dot-entry",
    },
    (coverage, dir) => {
      symlinkSync(join(dir, "connect/contracts/helper.ts"), join(dir, "connect/contracts/link.test.ts"));
      const again = listContractTests(dir);
      assert.deepEqual(again.tests, []);
      assert.deepEqual(again.problems, [
        'connect/contracts/"a b.test.ts" is not a contract test: the name must end in .test.ts and hold letters, digits, dot, dash and underscore only',
        "connect/contracts/helper.ts is not a contract test: the name must end in .test.ts and hold letters, digits, dot, dash and underscore only",
        "connect/contracts/link.test.ts is not a regular file",
        "connect/contracts/notes.md is not a contract test: the name must end in .test.ts and hold letters, digits, dot, dash and underscore only",
        "connect/contracts/sub is not a regular file",
      ]);
      assert.equal(coverage.testCount, 0);
      assert.equal(coverage.ok, false);
    },
  );
});

test("a contracts path that is a file, and a test file that is not text, are problems", () => {
  withTempDir((root) => {
    const dir = copyFixture("bell", root);
    mkdirSync(join(dir, "connect"));
    writeFileSync(join(dir, "connect", "contracts"), "not a folder");
    assert.deepEqual(listContractTests(dir), { tests: [], problems: ["connect/contracts is not a folder (or is a symlink)"] });
  });
  coverageOf({}, (_, dir) => {
    mkdirSync(join(dir, "connect", "contracts"), { recursive: true });
    writeFileSync(join(dir, "connect", "contracts", "binary.test.ts"), Buffer.from([0x2f, 0x2f, 0xff]));
    assert.deepEqual(listContractTests(dir).problems, ["connect/contracts/binary.test.ts is not valid UTF-8"]);
  });
});

test("a component with no assumption needs no contract test", () => {
  withTempDir((dir) => {
    const coverage = contractCoverage(dir, []);
    assert.deepEqual(coverage, { assumptions: [], problems: [], testCount: 0, ok: true });
  });
});
