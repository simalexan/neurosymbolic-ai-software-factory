import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { run as runClaims } from "../../bin/check-claims.ts";
import { run } from "../../bin/report.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { withTempDir } from "../component/helpers.ts";
import { evidenceVerdict, failing, MODEL, passingChecks, proofVerdict, withScenario, type Paths } from "./helpers.ts";

const BIN = resolve(import.meta.dirname, "..", "..", "bin", "report.ts");
const USAGE = "usage: report.ts <component> --proof <verdict.json> [--evidence <verdict.json>] [--connect <verdict.json>] [--rerun <file>] [--stdout] [--components-dir <dir>]\n";

function args(paths: Paths, ...extra: string[]): string[] {
  return ["bell", "--proof", paths.proof, ...(paths.evidence === undefined ? [] : ["--evidence", paths.evidence]), "--components-dir", paths.root, ...extra];
}

test("usage errors exit 2 and write nothing", () => {
  for (const argv of [[], ["bell"], ["--proof", "p.json"], ["bell", "other", "--proof", "p.json"], ["bell", "--proof"], ["bell", "--proof", "a", "--proof", "b"], ["bell", "--proof", "p.json", "--force"], ["bell", "--proof", "p.json", "--stdout", "--stdout"]]) {
    assert.deepEqual(run(argv), { code: 2, stdout: "", stderr: USAGE }, argv.join(" "));
  }
  withTempDir((root) => {
    assert.deepEqual(run(["Bell", "--proof", "p.json", "--components-dir", root]), { code: 2, stdout: "", stderr: 'report: not a component name: "Bell"\n' });
    assert.deepEqual(run(["bell", "--proof", "p.json", "--components-dir", root]), { code: 2, stdout: "", stderr: "report: no such component: bell\n" });
  });
});

test("a clean report is written to REPORT.md in the component folder, and the exit is 0", () => {
  withScenario({ model: MODEL, evidence: evidenceVerdict() }, (paths) => {
    assert.deepEqual(run(args(paths)), { code: 0, stdout: "wrote bell/REPORT.md\nREPORT clean\n", stderr: "" });
    const written = readFileSync(join(paths.dir, "REPORT.md"), "utf8");
    assert.equal(written.startsWith("# Report: component `bell`\n"), true);
    // The file is one the closed world of a component allows, and it passes the claims check.
    assert.deepEqual(listComponentFiles(paths.dir, { frozen: [] }).problems, []);
    assert.equal(runClaims([join(paths.dir, "REPORT.md")]).code, 0);
    // Written twice, it is the same file.
    assert.equal(run(args(paths)).code, 0);
    assert.equal(readFileSync(join(paths.dir, "REPORT.md"), "utf8"), written);
  });
});

test("--stdout prints the same report and writes nothing", () => {
  withScenario({ model: MODEL, evidence: evidenceVerdict() }, (paths) => {
    const printed = run(args(paths, "--stdout"));
    assert.equal(printed.code, 0);
    assert.equal(printed.stderr, "REPORT clean\n");
    assert.equal(existsSync(join(paths.dir, "REPORT.md")), false);
    run(args(paths));
    assert.equal(readFileSync(join(paths.dir, "REPORT.md"), "utf8"), printed.stdout);
  });
});

test("a report that says red or missing is still written, and the exit is 1 with the reasons", () => {
  const red = proofVerdict({ verdict: "red", checks: failing(passingChecks("proof"), { goals: "1 of 2 goals proven" }), goals: [{ id: 1, status: "proven" }, { id: 2, status: "unproven" }] });
  withScenario({ proof: red, model: MODEL }, (paths) => {
    assert.deepEqual(run(args(paths)), {
      code: 1,
      stdout: "wrote bell/REPORT.md\nnot clean: the proof gate is not green (red)\nnot clean: the evidence gate is not green (not-given)\nREPORT not clean\n",
      stderr: "",
    });
    const written = readFileSync(join(paths.dir, "REPORT.md"), "utf8");
    assert.match(written, /- Proof gate: \*\*red\*\*\./);
    assert.match(written, /- Evidence gate: \*\*no verdict\*\*\. No evidence verdict file was given\./);
  });
  withScenario({ proof: "absent" }, (paths) => {
    const outcome = run(args(paths, "--stdout"));
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stderr, "not clean: the proof gate is not green (missing)\nREPORT not clean\n");
    assert.match(outcome.stdout, /- Proof gate: \*\*no verdict\*\*\. The verdict file that was named does not exist\./);
  });
});

test("the report is never written through a symlink", () => {
  withScenario({}, (paths) => {
    const target = join(dirname(paths.root), "elsewhere.md");
    writeFileSync(target, "untouched");
    symlinkSync(target, join(paths.dir, "REPORT.md"));
    assert.deepEqual(run(args(paths)), { code: 2, stdout: "", stderr: "report: bell/REPORT.md is not a regular file; nothing was written\n" });
    assert.equal(readFileSync(target, "utf8"), "untouched");
  });
});

test("the report holds no absolute path, no date and no duration, and names neither verdict file", () => {
  withScenario({ model: MODEL, evidence: evidenceVerdict() }, (paths) => {
    const { stdout } = run(args(paths, "--stdout"));
    assert.equal(stdout.includes(dirname(paths.root)), false);
    assert.equal(stdout.includes("proof.json") || stdout.includes("evidence.json"), false);
    assert.equal(/(^|[^`A-Za-z0-9.])\/[A-Za-z]/m.test(stdout.replaceAll("connect/", "").replaceAll("Certs/", "")), false);
    assert.equal(/\b20[0-9]{2}-[0-9]{2}-[0-9]{2}\b|\b[0-9]+ ?ms\b|\b[0-9]+(\.[0-9]+)? ?seconds?\b/.test(stdout), false);
  });
});

test("run from the command line: the same bytes whatever the working directory, time zone and locale", () => {
  withScenario({ model: MODEL, evidence: evidenceVerdict() }, (paths) => {
    const runs = [
      { cwd: paths.root, env: { PATH: process.env["PATH"] ?? "", TZ: "UTC", LC_ALL: "C" } },
      { cwd: "/", env: { PATH: process.env["PATH"] ?? "", TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "1" } },
    ].map((options) => spawnSync(process.execPath, [BIN, ...args(paths, "--stdout")], { ...options, encoding: "utf8" }));
    for (const result of runs) {
      assert.equal(result.status, 0);
      assert.equal(result.stderr, "REPORT clean\n");
    }
    assert.equal(runs[0]?.stdout, runs[1]?.stdout);
    assert.equal(runs[0]?.stdout, run(args(paths, "--stdout")).stdout);
    assert.equal(spawnSync(process.execPath, [BIN], { encoding: "utf8" }).status, 2);
  });
  withScenario({ proof: "absent" }, (paths) => {
    assert.equal(spawnSync(process.execPath, [BIN, ...args(paths)], { encoding: "utf8" }).status, 1);
  });
});
