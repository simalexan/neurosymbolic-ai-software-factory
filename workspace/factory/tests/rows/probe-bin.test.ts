// probe.ts on its command line, every path that runs no Lean: usage, a missing component, a
// component with no check to probe, and the drivers it would run. The probe at work is in
// tests/lean/rows/probe.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { run as runProbeBin } from "../../bin/probe.ts";
import { probeDriver, refutationProof } from "../../src/rows/probe.ts";
import { tableDriver } from "../../src/rows/table.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import { bellWithRows, withRowsWorkspace } from "./helpers.ts";

const USAGE = "usage: probe.ts <component> [--bound <k>] [--handler <LeanName>]... [--keep] [--components-dir <dir>]\n";

test("usage: a malformed command line is exit 2 with the usage", () => {
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace);
    const dir = ["--components-dir", workspace.components];
    for (const args of [[], ["bell", "--bound", "17"], ["bell", "--bound", "-1"], ["bell", "--bound", "4", "--bound", "5"], ["bell", "--handler", "Impl.handler; #eval 1"], ["bell", "ledger"], ["bell", "--fast"]]) {
      assert.deepEqual(runProbeBin([...args, ...dir]), { code: 2, stdout: "", stderr: USAGE }, args.join(" "));
    }
    assert.deepEqual(runProbeBin(["ghost", ...dir]), { code: 2, stdout: "", stderr: "probe: no such component: ghost\n" });
  });
});

test("a component with no check in Check.lean is refused before any Lean runs, with a note per goal", () => {
  withRowsWorkspace((workspace) => {
    bellWithRows(workspace);
    const outcome = runProbeBin(["bell", "--components-dir", workspace.components]);
    assert.equal(outcome.code, 1);
    assert.deepEqual(outcome.stdout.trimEnd().split("\n"), [
      "note goal 1 has no check in Check.lean (Check.ok1), so the probe does not test it",
      "note goal 2 has no check in Check.lean (Check.ok2), so the probe does not test it",
      "REFUSED probe no goal of bell has a check in Check.lean; next: the writer writes Check.lean with Check.ok<N> and Check.goal<N> for each goal that fits the row form (factory-writing says how)",
    ]);
  });
});

test("the drivers and the refutation are kit text built from names, for the goals that have a check", () => {
  const driver = probeDriver("Spec.Handler", [{ label: "Impl.handler", term: "Impl.handler", kind: "implementation" }], [1, 3]);
  assert.match(driver, /^def handlers : List \(String × Spec\.Handler\) := \[$/m);
  assert.match(driver, /Check\.ok1 w \(Factory\.answers h\.step h\.init w\.calls\)/);
  assert.match(driver, /Check\.ok3 w/);
  assert.doesNotMatch(driver, /Check\.ok2/);
  assert.equal(refutationProof(1, "Impl.handler", "({ calls := [Spec.Call.press], pressed := true } : Check.World)"), "Factory.not_of_check Check.goal1 Impl.handler ({ calls := [Spec.Call.press], pressed := true } : Check.World) (by decide +kernel) (by decide +kernel)");
  // The table driver asks only the checks it is given, and prints no verdict of its own.
  const table = tableDriver([2]);
  assert.match(table, /if Check\.ok2 w rs then "1" else "0"/);
  assert.doesNotMatch(table, /Check\.ok1/);
  assert.match(tableDriver([]), /String\.join \(\[\] : List String\)/);
  // A refutation is what a writer pastes into a written file: the scan lets it through.
  assert.deepEqual(scanLean(`theorem t : ¬ Spec.Goal1 Impl.handler :=\n  ${refutationProof(1, "Impl.handler", "({ calls := [] } : Check.World)")}\n`, "written"), []);
});
