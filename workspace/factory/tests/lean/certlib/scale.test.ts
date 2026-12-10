// The three file shapes of lean/README.md at about 60, 500 and 2000 states, written by the
// reference writer for a machine whose size is a dial. Run this file with `node --test` to see
// the seconds each certificate took; the table in the README was measured the same way.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { answerType, assertAnswer, auditConstants } from "./audit.ts";
import { bellNo } from "./bell.ts";
import { buildModules, copyFixtures, createBuildTree, describeRun, exitStatus, leanErrors, removeBuildTree, stdoutOf, writeSource } from "./hermetic.ts";
import type { BuildTree } from "./hermetic.ts";
import { chunkDepth, chunkedNoFile, noFile, yesFile } from "./shapes.ts";
import type { NoCertificate } from "./shapes.ts";
import { explore, withWrongStart, withWrongSuccessor } from "./synthetic.ts";
import type { Explored } from "./synthetic.ts";

const MACHINES: readonly Explored[] = [
  explore("Scale63", { retries: 1, ticks: 2 }),
  explore("Scale500", { retries: 2, ticks: 13 }),
  explore("Scale2000", { retries: 7, ticks: 20 }),
];

function certificate(x: Explored, suffix: string, rows = x.rows): NoCertificate {
  return { module: `Certs.${x.name}_${suffix}`, model: x.name, state: `${x.name}.State`, machine: `${x.name}.machine`, bad: `${x.name}.KeptEarly`, rows };
}

function path(module: string): string {
  return `${module.replaceAll(".", "/")}.lean`;
}

function lineOf(source: string, startsWith: string): number {
  const index = source.split("\n").findIndex((line) => line.startsWith(startsWith));
  assert.notEqual(index, -1, `no line starts with ${startsWith}`);
  return index + 1;
}

function splitFile(x: Explored): string {
  const cert = `Certs.${x.name}_plain.cert`;
  const never = (theorem: string, bad: string): string =>
    `theorem ${theorem} : Factory.Machine.Never ${x.name}.machine ${x.name}.${bad} :=\n` +
    `  Factory.never_of_checkClosed ${x.name}.machine ${x.name}.${bad} ${cert} closed_ok (by decide +kernel)\n\n`;
  return (
    `import Factory\nimport ${x.name}\nimport Certs.${x.name}_plain\n\nnamespace Certs.${x.name}_split\n\n` +
    `theorem closed_ok : Factory.checkClosed ${x.name}.machine ${cert} = true := by decide +kernel\n\n` +
    never("kept_early", "KeptEarly") +
    never("too_many_tries", "TooManyTries") +
    `end Certs.${x.name}_split\n`
  );
}

describe("certificates at about 60, 500 and 2000 states", () => {
  let tree: BuildTree;
  const sources = new Map<string, string>();

  const write = (module: string, text: string): void => {
    sources.set(module, text);
    writeSource(tree, path(module), text);
  };

  /** Builds one module and expects exactly one Lean error, on the line that starts with `at` (plus `below`). */
  const expectRejectedAt = (module: string, at: string, below = 0): void => {
    const result = buildModules(tree, [module]);
    assert.equal(exitStatus(result), 1, describeRun(result));
    const errors = leanErrors(stdoutOf(result));
    assert.equal(errors.length, 1, describeRun(result));
    assert.equal(errors[0]?.file, path(module));
    assert.equal(errors[0]?.line, lineOf(sources.get(module) ?? "", at) + below);
    assert.match(errors[0]?.message ?? "", /^Tactic `decide` proved that the proposition\n {2}Factory\.check\w+ [\s\S]* =\s+true\nis false$/);
  };

  before(() => {
    tree = createBuildTree(["Model", ...MACHINES.map((x) => x.name), "Certs.+"]);
    copyFixtures(tree, (p) => p === "Model.lean" || p === "Audit.lean");
    for (const x of MACHINES) {
      writeSource(tree, `${x.name}.lean`, x.modelSource);
      write(`Certs.${x.name}_plain`, noFile(certificate(x, "plain")));
      write(`Certs.${x.name}_chunked`, chunkedNoFile(certificate(x, "chunked"), chunkDepth(x.rows.length, x.events)));
      write(`Certs.${x.name}_yes`, yesFile({ module: `Certs.${x.name}_yes`, model: x.name, state: `${x.name}.State`, event: `${x.name}.Event`, machine: `${x.name}.machine`, bad: `${x.name}.Deep`, steps: x.deepTrace }));
      write(`Certs.${x.name}_split`, splitFile(x));
    }
  });

  after(() => {
    removeBuildTree(tree);
  });

  test("the machines have the sizes the README table names", () => {
    assert.deepEqual(MACHINES.map((x) => [x.rows.length, x.transitions, x.deepTrace.length]), [[63, 378, 8], [500, 3000, 21], [1989, 11934, 38]]);
    assert.equal(chunkDepth(1989, 6), 2);
  });

  test("the library and the models build", () => {
    const result = buildModules(tree, ["Factory", "Model", ...MACHINES.map((x) => x.name)]);
    assert.equal(exitStatus(result), 0, describeRun(result));
  });

  for (const x of MACHINES) {
    for (const shape of ["plain", "chunked", "yes"]) {
      test(`${x.rows.length} states: the ${shape} certificate is accepted`, (t) => {
        const started = process.hrtime.bigint();
        const result = buildModules(tree, [`Certs.${x.name}_${shape}`]);
        const seconds = Number(process.hrtime.bigint() - started) / 1e9;
        assert.equal(exitStatus(result), 0, describeRun(result));
        t.diagnostic(`shape=${shape} states=${x.rows.length} transitions=${x.transitions} trace=${x.deepTrace.length} seconds=${seconds.toFixed(2)}`);
      });
    }
  }

  test("one closed list answers two questions, at every size", (t) => {
    const started = process.hrtime.bigint();
    const result = buildModules(tree, MACHINES.map((x) => `Certs.${x.name}_split`));
    assert.equal(exitStatus(result), 0, describeRun(result));
    t.diagnostic(`shape=split seconds=${(Number(process.hrtime.bigint() - started) / 1e9).toFixed(2)}`);
  });

  test("chunks cut below the last row are leaves, and a certificate may have no chunk at all", () => {
    for (const depth of [2, 3]) write(`Certs.Bell_depth${depth}`, chunkedNoFile({ ...bellNo("Q1"), module: `Certs.Bell_depth${depth}` }, depth));
    assert.equal((sources.get("Certs.Bell_depth2") ?? "").includes("Factory.checkRows_leaf"), true);
    assert.equal((sources.get("Certs.Bell_depth3") ?? "").includes("theorem chunk_0"), false);
    const result = buildModules(tree, ["Certs.Bell_depth2", "Certs.Bell_depth3"]);
    assert.equal(exitStatus(result), 0, describeRun(result));
  });

  test("the answers at size have exactly the expected types and rest on standard axioms only", () => {
    const loaded = ["Factory", ...MACHINES.flatMap((x) => [x.name, `Certs.${x.name}_plain`, `Certs.${x.name}_chunked`, `Certs.${x.name}_yes`, `Certs.${x.name}_split`])];
    for (const x of MACHINES) {
      const expected = (statement: "Never" | "Sometimes", bad: string): string => answerType(statement, `${x.name}.State`, `${x.name}.Event`, `${x.name}.machine`, `${x.name}.${bad}`);
      const names = ["plain.answer_no", "chunked.answer_no", "yes.answer_yes", "split.kept_early", "split.too_many_tries"].map((n) => `Certs.${x.name}_${n}`);
      const [plain, chunked, yes, kept, tries] = auditConstants(tree, loaded, names);
      assert.ok(plain && chunked && yes && kept && tries);
      assertAnswer(plain, expected("Never", "KeptEarly"));
      assertAnswer(chunked, expected("Never", "KeptEarly"));
      assertAnswer(yes, expected("Sometimes", "Deep"));
      assertAnswer(kept, expected("Never", "KeptEarly"));
      assertAnswer(tries, expected("Never", "TooManyTries"));
    }
  });

  describe("planted faults at 500 states", () => {
    const x = MACHINES[1];
    assert.ok(x);

    test("a wrong successor index in a plain certificate", () => {
      write("Certs.Fault_plain", noFile({ ...certificate(x, "x", withWrongSuccessor(x.rows, 250)), module: "Certs.Fault_plain" }));
      expectRejectedAt("Certs.Fault_plain", "theorem cert_ok :");
    });

    test("a wrong successor index inside a chunk fails that chunk's theorem and nothing else", () => {
      write("Certs.Fault_chunk", chunkedNoFile({ ...certificate(x, "x", withWrongSuccessor(x.rows, 250)), module: "Certs.Fault_chunk" }, 2));
      // Row 250 is even, so it sits in the right half of the tree; (250 - 2) / 2 = 124 is even again,
      // so it sits in the right half of that: the fourth chunk.
      expectRejectedAt("Certs.Fault_chunk", "theorem chunk_3 :");
    });

    test("a wrong successor index in a row above the chunks fails the theorem that joins them", () => {
      write("Certs.Fault_top", chunkedNoFile({ ...certificate(x, "x", withWrongSuccessor(x.rows, 1)), module: "Certs.Fault_top" }, 2));
      expectRejectedAt("Certs.Fault_top", "theorem rows_ok :", 1);
    });

    test("a list that is closed and starts at the wrong state fails the start check and nothing else", () => {
      write("Certs.Fault_start", chunkedNoFile({ ...certificate(x, "x", withWrongStart(x.rows)), module: "Certs.Fault_start" }, 2));
      expectRejectedAt("Certs.Fault_start", "theorem start_ok :");
    });

    test("a trace cut one step short", () => {
      const cut = { module: "Certs.Fault_trace", model: x.name, state: `${x.name}.State`, event: `${x.name}.Event`, machine: `${x.name}.machine`, bad: `${x.name}.Deep`, steps: x.deepTrace.slice(0, -1) };
      write("Certs.Fault_trace", yesFile(cut));
      expectRejectedAt("Certs.Fault_trace", "theorem trace_ok :");
    });
  });
});
