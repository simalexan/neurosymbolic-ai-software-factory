// The sample's observed step is what the tools give now: the harness, run on the sample's stand-in
// for production, writes connect/observed.json byte for byte; connect.ts generates Observed.lean
// from it; and connect/alpha.sha256, which factory.json freezes, approves the adapter that ran.
// This runs the sample's production stand-in, as `make observed-rerun COMPONENT=bell` does.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readManifest } from "../../src/component/manifest.ts";
import { checkObservedBytes, readAlphaApproval } from "../../src/connect/observed-check.ts";
import { parseObserved } from "../../src/connect/observed-format.ts";
import { runHarness } from "../../src/observe/run.ts";

const WORKSPACE = join(import.meta.dirname, "..", "..", "..", "..");
const SAMPLE = join(WORKSPACE, "components", "bell");

test("the sample's connect/observed.json is what the harness writes now, and Observed.lean what connect.ts generates from it", async () => {
  const text = readFileSync(join(SAMPLE, "connect", "observed.json"), "utf8");
  const recorded = parseObserved(text);
  assert.ok(recorded.ok, recorded.ok ? "" : recorded.problems.join("\n"));
  const again = await runHarness("bell", join(SAMPLE, "connect", "production", "alpha.ts"), recorded.value.production.commit);
  assert.equal(again.text, text, `${again.lines.join("\n")}\nwrite it again with: node .claude/factory/bin/observe.ts bell, then node .claude/factory/bin/connect.ts observed bell`);

  const manifest = readManifest(SAMPLE);
  assert.ok(manifest.ok);
  assert.ok(manifest.value.frozen.includes("connect/alpha.sha256"), "the sample freezes the approval of its abstraction");
  const checked = checkObservedBytes(readFileSync(join(SAMPLE, "connect", "observed.json")), readFileSync(join(SAMPLE, "Observed.lean")), readFileSync(join(SAMPLE, "connect", "alpha.sha256")), manifest.value.implementationType);
  assert.deepEqual(checked.problems, []);
  const approval = readAlphaApproval(readFileSync(join(SAMPLE, "connect", "alpha.sha256")));
  assert.ok(typeof approval !== "string");
  assert.equal(approval.path, "components/bell/connect/production/alpha.ts");
  assert.equal(approval.sha256, createHash("sha256").update(readFileSync(join(WORKSPACE, approval.path))).digest("hex"));
});
