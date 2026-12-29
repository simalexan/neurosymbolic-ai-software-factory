// The workspace makefile. Two kinds of test:
// - against the real workspace, without running anything slow: the goals `make help` lists, the
//   one line a goal prints when it is given no component, and the command lines `make -n` shows;
// - against a copy of the makefile in a throw-away workspace where a stub stands in for node, so
//   that the recipes' own logic runs: which gates the final gate starts, what it prints last, what
//   `report` hands to the report tool, and how test-lean puts the areas' output together.
// The stub records every call. No Lean and no real tool runs here.
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runTool } from "../../src/util/run-tool.ts";
import { transientDir } from "../../src/util/transient-dir.ts";

const KIT = join(import.meta.dirname, "..", "..");
const WORKSPACE = join(KIT, "..");
const MAKEFILE = join(WORKSPACE, "makefile");

/** The goals the brief and its amendments name, in the order the makefile lists them. */
const GOALS = [
  "help", "init", "typecheck", "test", "test-lean", "claims", "new", "build", "check-spec", "lakefile", "read-back", "freeze", "evidence",
  "factory-proof-gate", "factory-evidence-gate", "factory-connect-gate", "observed-rerun", "factory-component-gates", "factory-final-gate", "report", "kit-freeze",
];
const NEED_COMPONENT = ["new", "build", "check-spec", "lakefile", "read-back", "freeze", "evidence", "factory-proof-gate", "factory-evidence-gate", "factory-connect-gate", "observed-rerun", "report"];

type Made = { readonly status: number; readonly stdout: string; readonly stderr: string };

function make(cwd: string, args: readonly string[], env: Readonly<Record<string, string>> = {}): Made {
  // make, sh and the few tools the recipes use; node's own folder for the one question the makefile asks node.
  const path = [dirname(process.execPath), "/usr/bin", "/bin"].join(":");
  const result = runTool("make", args, { cwd, timeoutMs: 60_000, env: { PATH: path, HOME: process.env["HOME"] ?? "", LC_ALL: "C", ...env } });
  if (result.kind !== "exited") throw new Error(`make did not end by itself: ${result.kind}`);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

// ---------------------------------------------------------------------------------------------
// The real makefile, in the real workspace
// ---------------------------------------------------------------------------------------------

test("make help lists every goal on one line, and plain make is make help", () => {
  const help = make(WORKSPACE, ["help"]);
  assert.equal(help.status, 0);
  assert.equal(help.stderr, "");
  const listed = lines(help.stdout).map((line) => /^ {2}(\S+) +(\S.*)$/.exec(line));
  assert.equal(listed.every((match) => match !== null), true, help.stdout);
  assert.deepEqual(listed.map((match) => match?.[1]), GOALS);
  assert.deepEqual(make(WORKSPACE, []), help);
});

test("every goal is declared phony, so a file of the same name cannot stand in for it", () => {
  const text = readFileSync(MAKEFILE, "utf8").replaceAll("\\\n", " ");
  const phony = /^\.PHONY:(.*)$/m.exec(text)?.[1]?.split(/\s+/).filter((word) => word !== "") ?? [];
  assert.deepEqual([...phony].sort(), [...GOALS, "FORCE"].sort());
});

test("every bin the makefile starts exists", () => {
  const text = readFileSync(MAKEFILE, "utf8");
  const bins = [...new Set([...text.matchAll(/\$\(BIN\)\/([a-z-]+\.ts)/g)].map((match) => match[1] ?? ""))].sort();
  assert.deepEqual(bins, ["build.ts", "check-claims.ts", "check-spec.ts", "evidence.ts", "freeze.ts", "gate.ts", "kit-freeze.ts", "lakefile.ts", "new-component.ts", "observe.ts", "read-back.ts", "report.ts", "run-tests.ts"]);
  for (const bin of bins) assert.equal(existsSync(join(KIT, "bin", bin)), true, bin);
});

test("a goal that needs a component and gets none fails with one clear line and starts nothing", () => {
  for (const goal of NEED_COMPONENT) {
    const made = make(WORKSPACE, [goal]);
    assert.equal(made.status, 2, goal);
    assert.equal(made.stdout, "", goal);
    assert.deepEqual(
      lines(made.stderr).map((line) => line.replace(/^makefile:\d+: /, "")),
      [`*** ${goal} needs a component: make ${goal} COMPONENT=<name>.  Stop.`],
    );
  }
});

test("planted: a component name that is not one is refused by make itself, before any shell sees it", () => {
  for (const name of ["Bell", "a b", "bell;date", "$(date)", "${HOME}", "../bell", "a_b", "bell.x", "bell\ttwo", "-bell", "--thaw", "--paranoid"]) {
    for (const goal of ["build", "factory-proof-gate", "report"]) {
      const made = make(WORKSPACE, [goal, `COMPONENT=${name}`]);
      assert.equal(made.status, 2, `${goal} ${name}`);
      assert.equal(made.stdout, "");
      assert.equal(lines(made.stderr).length, 1);
      assert.match(made.stderr, /\*\*\* not a component name \(lowercase letters, digits and dashes\): /);
    }
  }
});

test("freeze needs the approver's name, DRAFT is 1 or nothing, and PARANOID is 1 or nothing", () => {
  const freeze = make(WORKSPACE, ["freeze", "COMPONENT=bell"]);
  assert.equal(freeze.status, 2);
  assert.equal(freeze.stdout, "");
  assert.deepEqual(lines(freeze.stderr).map((line) => line.replace(/^makefile:\d+: /, "")), ["*** freeze needs the name of the person who approves: make freeze COMPONENT=bell APPROVED_BY=<name>.  Stop."]);
  for (const goal of ["factory-proof-gate", "factory-evidence-gate", "factory-connect-gate", "report"]) {
    const made = make(WORKSPACE, ["-n", goal, "COMPONENT=bell", "PARANOID=yes"]);
    assert.equal(made.status, 2, goal);
    assert.match(made.stderr, /\*\*\* PARANOID is 1 or is not given\.  Stop\.$/m);
  }
  const draft = make(WORKSPACE, ["-n", "freeze", "COMPONENT=bell", "APPROVED_BY=x", "DRAFT=yes"]);
  assert.equal(draft.status, 2);
  assert.match(draft.stderr, /\*\*\* DRAFT is 1 or is not given\.  Stop\.$/m);
});

test("the command lines, as make -n shows them: each goal is one of the kit's tools", () => {
  const dry = (...args: string[]): string[] => {
    const made = make(WORKSPACE, ["-n", ...args]);
    assert.equal(made.status, 0, `${args.join(" ")}: ${made.stderr}`);
    return lines(made.stdout);
  };
  const bin = "factory/bin";
  assert.deepEqual(dry("init"), ["npm install"]);
  assert.deepEqual(dry("typecheck"), ["node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --pretty false", 'echo "TYPECHECK pass"']);
  assert.deepEqual(dry("test"), [`node ${bin}/run-tests.ts factory tests --skip tests/lean`]);
  assert.deepEqual(dry("new", "COMPONENT=lamp"), [`node ${bin}/new-component.ts lamp`]);
  assert.deepEqual(dry("build", "COMPONENT=bell"), [`node ${bin}/build.ts bell`]);
  assert.deepEqual(dry("check-spec", "COMPONENT=bell"), [`node ${bin}/check-spec.ts bell`]);
  assert.deepEqual(dry("lakefile", "COMPONENT=bell"), [`node ${bin}/lakefile.ts bell --write`]);
  assert.deepEqual(dry("read-back", "COMPONENT=bell"), [`node ${bin}/read-back.ts bundle bell`]);
  // The name is not written into the command: the shell reads it from the environment, whatever characters it holds.
  assert.deepEqual(dry("freeze", "COMPONENT=bell", 'APPROVED_BY=a "b" $(c) `d`'), [`node ${bin}/freeze.ts bell --approved-by "$FACTORY_APPROVED_BY"`]);
  assert.deepEqual(dry("freeze", "COMPONENT=bell", "APPROVED_BY=x", "DRAFT=1"), [`node ${bin}/freeze.ts bell --approved-by "$FACTORY_APPROVED_BY" --draft-answers`]);
  assert.deepEqual(dry("evidence", "COMPONENT=bell"), [`node ${bin}/evidence.ts bell`, `node ${bin}/lakefile.ts bell --write`]);
  assert.deepEqual(dry("kit-freeze"), [`node ${bin}/kit-freeze.ts`]);
  assert.deepEqual(dry("observed-rerun", "COMPONENT=bell"), [`node ${bin}/observe.ts bell --check`]);
  // One area of test-lean: the cheat suite's files share one process, and so one queue of gate runs; the gate area runs two files side by side; every other area one file after another, a process each.
  assert.deepEqual(dry("lean-area-cheats", "LEAN_LOGS=/logs"), [`node ${bin}/run-tests.ts factory tests/lean/cheats --one-process > "/logs/cheats.log" 2>&1; echo $? > "/logs/cheats.status"`]);
  assert.deepEqual(dry("lean-area-gate", "LEAN_LOGS=/logs"), [`node ${bin}/run-tests.ts factory tests/lean/gate --files-at-once 2 > "/logs/gate.log" 2>&1; echo $? > "/logs/gate.status"`]);
  assert.deepEqual(dry("lean-area-rows", "LEAN_LOGS=/logs"), [`node ${bin}/run-tests.ts factory tests/lean/rows > "/logs/rows.log" 2>&1; echo $? > "/logs/rows.status"`]);
  // One numbered part of an area's files goes after the area's own flags.
  assert.deepEqual(dry("lean-area-cheats", "LEAN_LOGS=/logs", "SHARD=2/6", "AREA=cheats"), [`node ${bin}/run-tests.ts factory tests/lean/cheats --one-process --shard 2/6 > "/logs/cheats.log" 2>&1; echo $? > "/logs/cheats.status"`]);
  // CI passes SHARD empty for the areas it does not split.
  assert.deepEqual(dry("lean-area-rows", "LEAN_LOGS=/logs", "SHARD="), dry("lean-area-rows", "LEAN_LOGS=/logs"));
  const claims = dry("claims");
  assert.equal(claims.length, 1);
  assert.match(claims[0] ?? "", new RegExp(`^node ${bin}/check-claims\\.ts .*\\.claude/commands/goals\\.md`));
});

test("the gate goals write their verdict under the kit's own transient directory", () => {
  // make runs with an environment of its own (no FACTORY_TRANSIENT_DIR), so the default is the one to expect, whatever this process was given.
  const verdicts = join(transientDir({}), "verdicts");
  for (const gate of ["proof", "evidence", "connect"]) {
    const standard = lines(make(WORKSPACE, ["-n", `factory-${gate}-gate`, "COMPONENT=bell"]).stdout).join("\n");
    assert.equal(standard.includes(`factory/bin/gate.ts ${gate} bell  --json "$file"`), true, standard);
    assert.equal(standard.includes(`file="${verdicts}/bell.${gate}.json"`), true, standard);
    const paranoid = lines(make(WORKSPACE, ["-n", `factory-${gate}-gate`, "COMPONENT=bell", "PARANOID=1"]).stdout).join("\n");
    assert.equal(paranoid.includes(`factory/bin/gate.ts ${gate} bell --paranoid --json "$file"`), true, paranoid);
  }
  // The makefile asks the kit's module, so another place set in the environment is followed.
  const elsewhere = make(WORKSPACE, ["-n", "factory-proof-gate", "COMPONENT=bell"], { FACTORY_TRANSIENT_DIR: "/somewhere/else/" });
  assert.equal(elsewhere.stdout.includes('file="/somewhere/else/verdicts/bell.proof.json"'), true, elsewhere.stdout);
});

test("every folder under tests/lean is an area of test-lean, and an unknown area is one clear line", () => {
  const areas = readdirSync(join(KIT, "tests", "lean"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const unknown = make(WORKSPACE, ["-n", "test-lean", "AREA=nope"]);
  assert.equal(unknown.status, 2);
  assert.deepEqual(lines(unknown.stderr).map((line) => line.replace(/^makefile:\d+: /, "")), [`*** no such area of Lean-running tests: nope. The areas are: ${areas.join(" ")}.  Stop.`]);
  assert.equal(areas.includes("sample") && areas.includes("build") && areas.includes("gate"), true);
  // The slowest areas start first; the rest follow in the order of their names.
  const started = [...make(WORKSPACE, ["-n", "test-lean"]).stdout.matchAll(/lean-area-([a-z]+)/g)].map((match) => match[1]);
  const slow = ["gate", "cheats", "audit", "rows"];
  assert.deepEqual(started, [...slow, ...areas.filter((area) => !slow.includes(area))]);
});

// ---------------------------------------------------------------------------------------------
// A copy of the makefile in a throw-away workspace, with a stub in place of node
// ---------------------------------------------------------------------------------------------

const STUB = `#!/bin/sh
# Stands in for node: records how it was called and answers as the test asked.
echo "$*" >> "$STUB_LOG"
if [ "$1" = "--input-type=module" ]; then printf '%s' "$STUB_TRANSIENT"; exit 0; fi
status=0
# Each line of the rules file: an exit status, then words. A call that holds the words ends with that status.
if [ -f "$STUB_RULES" ]; then
  while read -r code words; do
    case "$*" in *"$words"*) status=$code ;; esac
  done < "$STUB_RULES"
fi
# A gate that ran leaves a verdict file; one that could not run (status 2) leaves none.
previous=""
for arg in "$@"; do
  if [ "$previous" = "--json" ] && [ "$status" -ne 2 ]; then mkdir -p "$(dirname "$arg")"; echo '{}' > "$arg"; fi
  previous="$arg"
done
echo "stub: $*"
exit $status
`;

type Stubbed = {
  readonly root: string;
  readonly transient: string;
  /** Runs a goal with the stub as node. `rules` are lines `<status> <words>`. */
  readonly run: (args: readonly string[], rules?: readonly string[]) => Made & { readonly calls: string[] };
  /** Makes components/<name>/ with the given empty files. */
  readonly component: (name: string, files: readonly string[]) => void;
};

function withStub(areas: readonly string[], body: (stubbed: Stubbed) => void): void {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-makefile-")));
  try {
    cpSync(MAKEFILE, join(root, "makefile"));
    mkdirSync(join(root, "components"));
    for (const area of areas) mkdirSync(join(root, "factory", "tests", "lean", area), { recursive: true });
    const stub = join(root, "fake-node");
    writeFileSync(stub, STUB);
    chmodSync(stub, 0o755);
    const transient = join(root, "transient");
    const log = join(root, "calls.log");
    const rulesFile = join(root, "rules");
    body({
      root,
      transient,
      run: (args, rules = []) => {
        rmSync(log, { force: true });
        writeFileSync(rulesFile, rules.map((rule) => `${rule}\n`).join(""));
        const made = make(root, [...args, `NODE=${stub}`], { STUB_LOG: log, STUB_TRANSIENT: transient, STUB_RULES: rulesFile });
        // The makefile's question about the transient directory is not a tool call.
        const calls = existsSync(log) ? lines(readFileSync(log, "utf8")).filter((call) => !call.startsWith("--input-type=module")) : [];
        return { ...made, calls };
      },
      component: (name, files) => {
        mkdirSync(join(root, "components", name), { recursive: true });
        for (const file of files) {
          mkdirSync(dirname(join(root, "components", name, file)), { recursive: true });
          writeFileSync(join(root, "components", name, file), "");
        }
      },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const BIN = "factory/bin";

test("a gate goal runs the gate once and then prints the verdict file it wrote", () => {
  withStub([], ({ run, transient }) => {
    const file = `${transient}/verdicts/bell.proof.json`;
    const green = run(["factory-proof-gate", "COMPONENT=bell"]);
    assert.equal(green.status, 0);
    assert.deepEqual(green.calls, [`${BIN}/gate.ts proof bell --json ${file}`]);
    assert.deepEqual(lines(green.stdout), [`stub: ${BIN}/gate.ts proof bell --json ${file}`, `verdict file: ${file}`]);

    const paranoid = run(["factory-evidence-gate", "COMPONENT=bell", "PARANOID=1"]);
    assert.deepEqual(paranoid.calls, [`${BIN}/gate.ts evidence bell --paranoid --json ${transient}/verdicts/bell.evidence.json`]);
    assert.equal(lines(paranoid.stdout).at(-1), `verdict file: ${transient}/verdicts/bell.evidence.json`);
  });
});

test("a red gate fails the goal and its verdict file is still named; a gate that could not run names none and leaves no older file", () => {
  withStub([], ({ run, transient }) => {
    const file = `${transient}/verdicts/bell.proof.json`;
    const red = run(["factory-proof-gate", "COMPONENT=bell"], ["1 gate.ts proof"]);
    assert.notEqual(red.status, 0);
    assert.equal(lines(red.stdout).at(-1), `verdict file: ${file}`);
    assert.equal(existsSync(file), true);

    // The file of the red run is still there. A run that cannot start must not leave it to be taken for its own.
    const none = run(["factory-proof-gate", "COMPONENT=bell"], ["2 gate.ts proof"]);
    assert.notEqual(none.status, 0);
    assert.equal(none.stdout.includes("verdict file:"), false);
    assert.equal(existsSync(file), false);
  });
});

test("planted: a value given on the command line is text: make runs no function call written inside it, and neither does the shell", () => {
  withStub(["alpha"], ({ run, root }) => {
    const marker = join(root, "ran");
    const call = `$(shell touch ${marker})`;
    for (const args of [
      ["build", `COMPONENT=${call}`],
      ["factory-proof-gate", "COMPONENT=bell", `PARANOID=${call}`],
      ["test-lean", `AREA=${call}`],
      ["test-lean", `JOBS=${call}`],
    ]) {
      const made = run(args);
      assert.equal(made.status, 2, args.join(" "));
      assert.deepEqual(made.calls, [], args.join(" "));
      assert.equal(existsSync(marker), false, args.join(" "));
    }
    // The approver's name may hold anything. It reaches the tool as it was typed.
    const name = `Ada "the first" ${call} \`touch ${marker}\` $HOME; touch ${marker}`;
    const frozen = run(["freeze", "COMPONENT=bell", `APPROVED_BY=${name}`]);
    assert.equal(frozen.status, 0, frozen.stderr);
    assert.deepEqual(frozen.calls, [`${BIN}/freeze.ts bell --approved-by ${name}`]);
    assert.equal(existsSync(marker), false);
  });
});

test("evidence writes the lakefile after the certificates, and not at all when the search tool refused", () => {
  withStub([], ({ run }) => {
    const done = run(["evidence", "COMPONENT=bell"]);
    assert.equal(done.status, 0);
    assert.deepEqual(done.calls, [`${BIN}/evidence.ts bell`, `${BIN}/lakefile.ts bell --write`]);
    const refused = run(["evidence", "COMPONENT=bell"], ["1 evidence.ts"]);
    assert.notEqual(refused.status, 0);
    assert.deepEqual(refused.calls, [`${BIN}/evidence.ts bell`]);
  });
});

test("report runs the gates itself and hands the report tool those fresh files, never one it found", () => {
  withStub([], ({ run, component, transient }) => {
    component("plain", []);
    component("bell", ["model.json"]);
    // A verdict file lying where the gate goals write theirs. The report must not be given it.
    mkdirSync(join(transient, "verdicts"), { recursive: true });
    writeFileSync(join(transient, "verdicts", "bell.proof.json"), '{"planted":true}');

    const withModel = run(["report", "COMPONENT=bell"]);
    assert.equal(withModel.status, 0);
    assert.equal(withModel.calls.length, 3);
    const fresh = /^factory\/bin\/gate\.ts proof bell --json (.+\/report-[A-Za-z0-9]+)\/proof\.json$/.exec(withModel.calls[0] ?? "")?.[1];
    assert.notEqual(fresh, undefined, withModel.calls[0]);
    assert.equal(fresh?.startsWith(`${transient}/report-`), true);
    assert.deepEqual(withModel.calls.slice(1), [`${BIN}/gate.ts evidence bell --json ${fresh}/evidence.json`, `${BIN}/report.ts bell --proof ${fresh}/proof.json --evidence ${fresh}/evidence.json`]);
    // The fresh files are gone afterwards, and the planted one was neither read nor touched.
    assert.deepEqual(readdirSync(transient), ["verdicts"]);
    assert.equal(readFileSync(join(transient, "verdicts", "bell.proof.json"), "utf8"), '{"planted":true}');

    const noModel = run(["report", "COMPONENT=plain", "PARANOID=1"]);
    assert.equal(noModel.status, 0);
    assert.equal(noModel.calls.length, 2);
    assert.match(noModel.calls[0] ?? "", /gate\.ts proof plain --paranoid --json .+\/proof\.json$/);
    assert.match(noModel.calls[1] ?? "", /report\.ts plain --proof \S+\/proof\.json$/);
  });
});

test("report on a component with an observed step runs the connect gate and the re-run itself, and hands the report tool both fresh files", () => {
  withStub([], ({ run, component, transient }) => {
    component("bell", ["model.json", "connect/observed.json"]);
    const made = run(["report", "COMPONENT=bell", "PARANOID=1"]);
    assert.equal(made.status, 0, made.stderr);
    const fresh = /^factory\/bin\/gate\.ts proof bell --paranoid --json (.+\/report-[A-Za-z0-9]+)\/proof\.json$/.exec(made.calls[0] ?? "")?.[1];
    assert.notEqual(fresh, undefined, made.calls[0]);
    assert.deepEqual(made.calls.slice(1), [
      `${BIN}/gate.ts evidence bell --paranoid --json ${fresh}/evidence.json`,
      `${BIN}/gate.ts connect bell --paranoid --json ${fresh}/connect.json`,
      `${BIN}/observe.ts bell --check`,
      `${BIN}/report.ts bell --proof ${fresh}/proof.json --evidence ${fresh}/evidence.json --connect ${fresh}/connect.json --rerun ${fresh}/rerun.txt`,
    ]);
    // What the re-run printed is shown, and it went to the report tool through the fresh folder only.
    assert.equal(made.stdout.includes(`stub: ${BIN}/observe.ts bell --check`), true);
    assert.deepEqual(readdirSync(transient), []);

    // A failed re-run does not stop the report: the report says so. A connect gate that could not run does.
    const failed = run(["report", "COMPONENT=bell"], ["1 observe.ts"]);
    assert.equal(failed.status, 0);
    assert.equal(failed.calls.length, 5);
    const noConnect = run(["report", "COMPONENT=bell"], ["2 gate.ts connect"]);
    assert.notEqual(noConnect.status, 0);
    assert.equal(noConnect.calls.length, 3);
    assert.equal(lines(noConnect.stdout).at(-1), "REPORT not written: the connect gate could not run, so there is no verdict to report");
  });
});

test("report: a red gate does not stop the report, a gate that could not run does, and the report tool's answer is the goal's", () => {
  withStub([], ({ run, component, transient }) => {
    component("bell", ["model.json"]);
    const red = run(["report", "COMPONENT=bell"], ["1 gate.ts proof", "1 gate.ts evidence"]);
    assert.equal(red.status, 0);
    assert.equal(red.calls.length, 3);

    const notClean = run(["report", "COMPONENT=bell"], ["1 report.ts"]);
    assert.notEqual(notClean.status, 0);
    assert.equal(notClean.calls.length, 3);

    const noProof = run(["report", "COMPONENT=bell"], ["2 gate.ts proof"]);
    assert.notEqual(noProof.status, 0);
    assert.equal(noProof.calls.length, 1);
    assert.equal(lines(noProof.stdout).at(-1), "REPORT not written: the proof gate could not run, so there is no verdict to report");

    const noEvidence = run(["report", "COMPONENT=bell"], ["2 gate.ts evidence"]);
    assert.notEqual(noEvidence.status, 0);
    assert.equal(noEvidence.calls.length, 2);
    assert.equal(lines(noEvidence.stdout).at(-1), "REPORT not written: the evidence gate could not run, so there is no verdict to report");
    assert.deepEqual(readdirSync(transient), []);
  });
});

test("test-lean runs every area, prints what each printed in the order of their names, and ends with one line", () => {
  withStub(["beta", "alpha"], ({ run, transient }) => {
    const pass = run(["test-lean"]);
    assert.equal(pass.status, 0, pass.stderr);
    assert.deepEqual([...pass.calls].sort(), [`${BIN}/run-tests.ts factory tests/lean/alpha`, `${BIN}/run-tests.ts factory tests/lean/beta`]);
    assert.deepEqual(lines(pass.stdout), [
      "test-lean: 2 areas, 4 at a time (alpha beta); what each one printed follows when all have ended",
      "=== tests/lean/alpha ===",
      `stub: ${BIN}/run-tests.ts factory tests/lean/alpha`,
      "=== tests/lean/beta ===",
      `stub: ${BIN}/run-tests.ts factory tests/lean/beta`,
      "TEST-LEAN pass: 2 areas (alpha beta)",
    ]);
    // The same lines when the areas run one after another.
    assert.deepEqual(lines(run(["test-lean", "JOBS=1"]).stdout).slice(1), lines(pass.stdout).slice(1));
    assert.deepEqual(readdirSync(transient), []);
  });
});

test("planted: one failing area fails test-lean, is named in the last line, and the other areas still ran", () => {
  withStub(["alpha", "beta", "gamma"], ({ run }) => {
    const made = run(["test-lean"], ["1 tests/lean/beta"]);
    assert.notEqual(made.status, 0);
    assert.equal(made.calls.length, 3);
    assert.equal(lines(made.stdout).at(-1), "TEST-LEAN fail: beta");
    assert.equal(made.stdout.includes(`stub: ${BIN}/run-tests.ts factory tests/lean/gamma`), true);
  });
});

test("test-lean AREA=<area> runs that area alone; with no area at all it fails", () => {
  withStub(["alpha", "beta"], ({ run }) => {
    const one = run(["test-lean", "AREA=beta"]);
    assert.equal(one.status, 0);
    assert.deepEqual(one.calls, [`${BIN}/run-tests.ts factory tests/lean/beta`]);
    assert.equal(lines(one.stdout).at(-1), "TEST-LEAN pass: 1 area (beta)");
    const step = run(["lean-area-beta"]);
    assert.equal(step.status, 2);
    assert.match(step.stderr, /\*\*\* lean-area-beta is a step of test-lean\. Run: make test-lean AREA=beta\.  Stop\./);
  });
  withStub([], ({ run }) => {
    const none = run(["test-lean"]);
    assert.equal(none.status, 2);
    assert.deepEqual(none.calls, []);
    assert.match(none.stderr, /\*\*\* no area of Lean-running tests under factory\/tests\/lean\.  Stop\./);
  });
});

test("test-lean SHARD=<i>/<n> runs that part of one area, and the last line does not claim the whole area", () => {
  withStub(["alpha", "beta"], ({ run }) => {
    const part = run(["test-lean", "AREA=beta", "SHARD=2/6"]);
    assert.equal(part.status, 0, part.stderr);
    assert.deepEqual(part.calls, [`${BIN}/run-tests.ts factory tests/lean/beta --shard 2/6`]);
    assert.equal(lines(part.stdout).at(-1), "TEST-LEAN pass: 1 area (beta), shard 2/6 only");
    const whole = run(["test-lean", "AREA=beta", "SHARD="]);
    assert.deepEqual(whole.calls, [`${BIN}/run-tests.ts factory tests/lean/beta`]);
    assert.equal(lines(whole.stdout).at(-1), "TEST-LEAN pass: 1 area (beta)");
  });
});

test("planted: a SHARD that is not one, or has no area, is refused and starts nothing", () => {
  withStub(["alpha"], ({ run, root }) => {
    const marker = join(root, "ran");
    const notOne = "SHARD is <i>/<n>, such as 2/6, or is not given";
    const noArea = "SHARD needs an area: make test-lean AREA=<area> SHARD=<i>/<n>";
    for (const [args, why] of [
      [["test-lean", "AREA=alpha", "SHARD=x"], notOne],
      [["test-lean", "AREA=alpha", "SHARD=1/2 3"], notOne],
      [["test-lean", "AREA=alpha", `SHARD=$(shell touch ${marker})`], notOne],
      [["test-lean", "SHARD=2/6"], noArea],
    ] as const) {
      const made = run(args);
      assert.equal(made.status, 2, args.join(" "));
      assert.deepEqual(made.calls, [], args.join(" "));
      assert.equal(made.stderr.includes(`*** ${why}.  Stop.`), true, made.stderr);
      assert.equal(existsSync(marker), false, args.join(" "));
    }
  });
});

const COMPONENT_GREEN = "COMPONENT GATES green: at the paranoid level the proof gate, the evidence gate where there is a model and the connect gate with the observed re-run where there is an observed step, for:";

test("the component gates: the final gate's gates and re-runs for every frozen component, without the tests, and one closing line", () => {
  withStub(["alpha"], ({ run, component, transient }) => {
    component("bell", ["frozen.sha256", "model.json", "connect/observed.json"]);
    component("lamp", ["frozen.sha256"]);
    component("turnstile", ["goals.md", "world.md", "connect/observed.json"]);
    const made = run(["factory-component-gates", "COMPONENT=other", "PARANOID="]);
    assert.equal(made.status, 0, made.stderr);
    assert.deepEqual(made.calls, [
      `${BIN}/gate.ts proof bell --paranoid --json ${transient}/verdicts/bell.proof.json`,
      `${BIN}/gate.ts evidence bell --paranoid --json ${transient}/verdicts/bell.evidence.json`,
      `${BIN}/gate.ts connect bell --paranoid --json ${transient}/verdicts/bell.connect.json`,
      `${BIN}/observe.ts bell --check`,
      `${BIN}/gate.ts proof lamp --paranoid --json ${transient}/verdicts/lamp.proof.json`,
    ]);
    assert.ok(lines(made.stdout).includes("=== proof gate: bell ==="), made.stdout);
    assert.equal(lines(made.stdout).at(-1), `${COMPONENT_GREEN} bell lamp; not frozen and so not gated: turnstile`);
  });
});

test("planted: the component gates are red with no frozen component, and name each part that failed", () => {
  withStub(["alpha"], ({ run, component }) => {
    const empty = run(["factory-component-gates"]);
    assert.notEqual(empty.status, 0);
    assert.equal(lines(empty.stdout).at(-1), "COMPONENT GATES red: no-frozen-component");
    component("bell", ["frozen.sha256", "model.json", "connect/observed.json"]);
    component("lamp", ["frozen.sha256"]);
    for (const [rule, name] of [["1 gate.ts proof bell", "proof-gate:bell"], ["1 observe.ts bell", "observed-rerun:bell"], ["2 gate.ts proof lamp", "proof-gate:lamp"]] as const) {
      const made = run(["factory-component-gates"], [rule]);
      assert.notEqual(made.status, 0, rule);
      assert.equal(made.calls.length, 5, rule);
      assert.equal(lines(made.stdout).at(-1), `COMPONENT GATES red: ${name}`, rule);
    }
  });
});

const FINAL_GREEN = "FINAL GATE green: typecheck, test, test-lean, and at the paranoid level the proof gate, the evidence gate where there is a model and the connect gate with the observed re-run where there is an observed step, for:";

test("the final gate: the tooling checks, and beside the Lean-running tests the gates at the paranoid level for every frozen component, the re-run where there is an observed step, and one closing line", () => {
  withStub(["alpha"], ({ run, component, transient }) => {
    component("bell", ["frozen.sha256", "model.json", "connect/observed.json"]);
    component("lamp", ["frozen.sha256"]);
    component("turnstile", ["goals.md", "world.md", "connect/observed.json"]);
    const made = run(["factory-final-gate"]);
    assert.equal(made.status, 0, made.stderr);
    // The type check, the fast tests and then the gates run one after another beside the Lean-running tests, so test-lean's call falls anywhere among them.
    const lean = `${BIN}/run-tests.ts factory tests/lean/alpha`;
    assert.equal(made.calls.filter((call) => call === lean).length, 1);
    assert.deepEqual(made.calls.filter((call) => call !== lean), [
      "node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --pretty false",
      `${BIN}/run-tests.ts factory tests --skip tests/lean`,
      `${BIN}/gate.ts proof bell --paranoid --json ${transient}/verdicts/bell.proof.json`,
      `${BIN}/gate.ts evidence bell --paranoid --json ${transient}/verdicts/bell.evidence.json`,
      `${BIN}/gate.ts connect bell --paranoid --json ${transient}/verdicts/bell.connect.json`,
      `${BIN}/observe.ts bell --check`,
      `${BIN}/gate.ts proof lamp --paranoid --json ${transient}/verdicts/lamp.proof.json`,
    ]);
    assert.equal(lines(made.stdout).at(-1), `${FINAL_GREEN} bell lamp; not frozen and so not gated: turnstile`);
  });
});

test("planted: with no frozen component the final gate is red, whatever else passed", () => {
  withStub(["alpha"], ({ run, component }) => {
    const empty = run(["factory-final-gate"]);
    assert.notEqual(empty.status, 0);
    assert.equal(lines(empty.stdout).at(-1), "FINAL GATE red: no-frozen-component");
    component("turnstile", ["goals.md", "world.md"]);
    const unfrozen = run(["factory-final-gate"]);
    assert.notEqual(unfrozen.status, 0);
    assert.equal(lines(unfrozen.stdout).at(-1), "FINAL GATE red: no-frozen-component; not frozen and so not gated: turnstile");
    assert.equal(unfrozen.calls.some((call) => call.includes("gate.ts")), false);
  });
});

test("planted: each failing part makes the final gate red and is named, and everything after it still runs", () => {
  withStub(["alpha"], ({ run, component }) => {
    component("bell", ["frozen.sha256", "model.json", "connect/observed.json"]);
    component("lamp", ["frozen.sha256"]);
    const cases: readonly (readonly [string, string])[] = [
      ["1 tsc", "typecheck"],
      ["1 tests --skip", "test"],
      ["1 tests/lean/alpha", "test-lean"],
      ["1 gate.ts proof bell", "proof-gate:bell"],
      ["1 gate.ts evidence bell", "evidence-gate:bell"],
      ["1 gate.ts connect bell", "connect-gate:bell"],
      ["1 observe.ts bell", "observed-rerun:bell"],
      ["2 observe.ts bell", "observed-rerun:bell"],
      ["2 gate.ts proof lamp", "proof-gate:lamp"],
    ];
    for (const [rule, name] of cases) {
      const made = run(["factory-final-gate"], [rule]);
      assert.notEqual(made.status, 0, rule);
      assert.equal(made.calls.length, 8, rule);
      assert.equal(lines(made.stdout).at(-1), `FINAL GATE red: ${name}`, rule);
    }
    const two = run(["factory-final-gate"], ["1 tests --skip", "1 gate.ts evidence bell"]);
    assert.equal(lines(two.stdout).at(-1), "FINAL GATE red: test evidence-gate:bell");
  });
});

test("planted: the final gate runs every area of Lean-running tests, also when one is named on its command line", () => {
  withStub(["alpha", "beta"], ({ run, component }) => {
    component("bell", ["frozen.sha256"]);
    const made = run(["factory-final-gate", "AREA=alpha", "SHARD=1/2", "COMPONENT=other", "PARANOID="]);
    assert.equal(made.status, 0, made.stderr);
    assert.deepEqual(
      made.calls.filter((call) => call.includes("tests/lean/")).sort(),
      [`${BIN}/run-tests.ts factory tests/lean/alpha`, `${BIN}/run-tests.ts factory tests/lean/beta`],
    );
    // And what it was given for COMPONENT and PARANOID changes neither which components are gated nor the level.
    assert.deepEqual(made.calls.filter((call) => call.includes("gate.ts")).map((call) => call.split(" --json ")[0]), [`${BIN}/gate.ts proof bell --paranoid`]);
  });
});
