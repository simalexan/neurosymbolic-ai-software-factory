import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "../../src/gate/args.ts";

test("the two words choose the gate and the component; every option defaults to off", () => {
  assert.deepEqual(parseArgs(["proof", "bell"]), { gate: "proof", component: "bell", paranoid: false, keep: false, jsonFile: undefined, componentsDir: undefined });
  assert.deepEqual(parseArgs(["evidence", "bell"])?.gate, "evidence");
});

test("options may stand anywhere and are read with their values", () => {
  const args = parseArgs(["--json", "out/verdict.json", "proof", "--paranoid", "bell", "--components-dir", "/tmp/c", "--keep"]);
  assert.deepEqual(args, { gate: "proof", component: "bell", paranoid: true, keep: true, jsonFile: "out/verdict.json", componentsDir: "/tmp/c" });
});

test("anything unexpected is a usage error, never a guess", () => {
  const wrong: string[][] = [
    [],
    ["proof"],
    ["bell", "proof"],
    ["both", "bell"],
    ["proof", "bell", "extra"],
    ["proof", "bell", "--fast"],
    ["proof", "bell", "--paranoid", "--paranoid"],
    ["proof", "bell", "--keep", "--keep"],
    ["proof", "bell", "--json"],
    ["proof", "bell", "--json", ""],
    ["proof", "bell", "--json", "a.json", "--json", "b.json"],
    ["proof", "bell", "--components-dir"],
    ["proof", "bell", "-p"],
    ["proof", "bell", "--skip-scan"],
  ];
  for (const argv of wrong) assert.equal(parseArgs(argv), null, argv.join(" "));
});
