// The generator of Observed.lean, held to Lean itself: a file that imports the generated module
// states, for every row of the table, that `Observed.handler.step` gives the row's next state and
// response, and for every state the value of each view, each by `rfl`; Lean must accept all of
// them. A planted wrong expectation must make the same build fail, so the check reads the rows.
// This is what guards the generator, which the connect gate trusts: a generator bug would make Lean
// prove the goals about another table than connect/observed.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderLakefile } from "../../../src/component/lakefile.ts";
import { parseObserved, renderObserved, type ObservedFile } from "../../../src/connect/observed-format.ts";
import { renderObservedLean } from "../../../src/connect/observed-lean.ts";
import { compiledModules, exitStatus, lakeBuild, output, withTree, write } from "../component/hermetic.ts";

const WORKSPACE = join(import.meta.dirname, "..", "..", "..", "..", "..");
const SPEC = readFileSync(join(WORKSPACE, "components", "bell", "Spec.lean"), "utf8");

/** One `rfl` per row and per view value, about the generated handler. */
function checks(file: ObservedFile, plantedWrong = false): string {
  const state = (id: number): string => `Observed.State.s${id}`;
  const lines = ["import Observed", "", "namespace Check", ""];
  file.rows.forEach((row, index) => {
    if ("throws" in row) throw new Error("a total table only");
    const response = plantedWrong && index === 0 ? (row.response === "ring" ? "silent" : "ring") : row.response;
    lines.push(`example : Observed.handler.step ${state(row.state)} Spec.Call.${row.call} = (${state(row.next)}, Spec.Response.${response}) := rfl`);
  });
  for (const view of file.views) {
    for (const entry of file.states) lines.push(`example : Observed.handler.${view.name} ${state(entry.id)} = ${String(entry.views[view.name])} := rfl`);
  }
  lines.push(`example : Observed.handler.init = ${state(0)} := rfl`, "", "end Check", "");
  return lines.join("\n");
}

/** A table of `count` states: a press counter that stops at the last state; the first press rings. */
function counter(count: number): ObservedFile {
  const states = Array.from({ length: count }, (_, id) => ({ id, abstract: { presses: id }, views: { rung: id > 0 }, concretizations: 1 }));
  const rows = states.flatMap((entry) => [
    { state: entry.id, call: "press", next: Math.min(entry.id + 1, count - 1), response: entry.id === 0 ? "ring" : "silent" },
    { state: entry.id, call: "noise", next: entry.id, response: "silent" },
  ]);
  const file: ObservedFile = {
    observed: 1,
    component: "bell",
    production: { commit: null, harness: "0".repeat(64), alpha: "1".repeat(64) },
    calls: [
      { name: "press", concretizations: 1 },
      { name: "noise", concretizations: 1 },
    ],
    views: [{ name: "rung", type: "bool" }],
    states,
    rows,
    traces: [],
    histories: { depth: 1, runs: 2 },
  };
  const parsed = parseObserved(renderObserved(file));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
  return parsed.value;
}

function build(file: ObservedFile, check: string): { status: number | string; text: string; modules: string[] } {
  return withTree((tree) => {
    const dir = tree.component("bell");
    write(dir, { "Spec.lean": SPEC, "Observed.lean": renderObservedLean(file, "Spec.Handler"), "Check.lean": check, "lakefile.toml": renderLakefile("bell", ["Check", "Observed", "Spec"]) });
    const result = lakeBuild(tree, dir);
    return { status: exitStatus(result), text: output(result), modules: compiledModules(dir) };
  });
}

test("the sample's generated handler gives, for every row of connect/observed.json, its next state and response, and every view's value", () => {
  const parsed = parseObserved(readFileSync(join(WORKSPACE, "components", "bell", "connect", "observed.json"), "utf8"));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("\n"));
  const built = build(parsed.value, checks(parsed.value));
  assert.equal(built.status, 0, built.text);
  assert.deepEqual(built.modules, ["Check", "Observed", "Spec"]);
});

test("a table of 200 states: every row and every view value, by rfl", () => {
  const file = counter(200);
  const built = build(file, checks(file));
  assert.equal(built.status, 0, built.text);
});

test("planted: one wrong expectation about the first row fails the build, so the check reads the rows", () => {
  const file = counter(3);
  const built = build(file, checks(file, true));
  assert.notEqual(built.status, 0);
  assert.match(built.text, /Check\.lean:5:/);
});
