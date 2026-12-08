// evidence.ts: every question of every machine, the certificate files, evidence.json, and lines that only ever claim.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs, run } from "../../bin/evidence.ts";
import { listComponentFiles } from "../../src/component/files.ts";
import { writeLakefile } from "../../src/component/lakefile.ts";
import { readEvidenceFile } from "../../src/evidence/evidence-file.ts";
import { scanLean } from "../../src/scan/scan-lean.ts";
import type { EvidenceAnswer } from "../../src/types.ts";
import { listFiles } from "../../src/util/paths.ts";
import { installFixture, modelSource, readmeFile, smallModelJson, withTempDir, writeComponent } from "./helpers.ts";

const EVIDENCE = join(import.meta.dirname, "..", "..", "bin", "evidence.ts");

const ORDER_LINES = `claims no Q1 all: 7 states, 14 transitions (Certs/Q1_all.lean)
claims no Q1 without signature: 7 states, 14 transitions (Certs/Q1_signature.lean)
claims yes Q1 without dedupe: 2 events (Certs/Q1_dedupe.lean)
claims no Q1 without paidFirst: 7 states, 14 transitions (Certs/Q1_paidFirst.lean)
claims no Q2 all: 7 states, 14 transitions (Certs/Q2_all.lean)
claims yes Q2 without signature: 1 event (Certs/Q2_signature.lean)
claims no Q2 without dedupe: 9 states, 18 transitions (Certs/Q2_dedupe.lean)
claims no Q2 without paidFirst: 7 states, 14 transitions (Certs/Q2_paidFirst.lean)
claims yes Q3 all: 1 event (Certs/Q3_all.lean)
claims yes Q3 without signature: 1 event (Certs/Q3_signature.lean)
claims yes Q3 without dedupe: 1 event (Certs/Q3_dedupe.lean)
claims yes Q3 without paidFirst: 1 event (Certs/Q3_paidFirst.lean)
`;

const ORDER_TAIL = `EVIDENCE written for order: 12 certificates under Certs/ and evidence.json
Bounds of the model (model.json), part of every answer:
  - One order and one payment.
  - Fulfilments are counted up to two.
  - Calls are counted up to three.
These are the search tool's claims. Run the evidence gate: only Lean's check of each certificate counts.
`;

const LAKEFILE_NOTE = "note lakefile.toml is not the generated text for the Lean modules now present; run: node .claude/factory/bin/lakefile.ts order --write\n";

const ORDER_CERTIFICATES = ["Q1_all", "Q1_dedupe", "Q1_paidFirst", "Q1_signature", "Q2_all", "Q2_dedupe", "Q2_paidFirst", "Q2_signature", "Q3_all", "Q3_dedupe", "Q3_paidFirst", "Q3_signature"].map((stem) => `Certs/${stem}.lean`);

/** Every file of a folder with its bytes, for comparing two runs. */
function snapshot(dir: string): Record<string, string> {
  return Object.fromEntries(listFiles(dir, "").map((path) => [path, readFileSync(join(dir, path), "utf8")]));
}

function answer(question: string, without: string | null, states: number, transitions: number): EvidenceAnswer {
  return { question, without, answer: "no", states, transitions, trace: null, certificate: `Certs/${question}_${without ?? "all"}.lean` };
}

function yes(question: string, without: string | null, trace: readonly string[]): EvidenceAnswer {
  return { question, without, answer: "yes", states: null, transitions: null, trace, certificate: `Certs/${question}_${without ?? "all"}.lean` };
}

test("every question is asked of the full machine and of each machine with one switch removed", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    assert.deepEqual(await run(["order", "--components-dir", dir]), { code: 0, stdout: ORDER_LINES + ORDER_TAIL + LAKEFILE_NOTE, stderr: "" });
    assert.deepEqual(listFiles(component, "Certs"), ORDER_CERTIFICATES);

    const evidence = readEvidenceFile(component);
    assert.equal(evidence.ok, true);
    assert.deepEqual(evidence.ok && evidence.value, {
      component: "order",
      answers: [
        answer("Q1", null, 7, 14),
        answer("Q1", "signature", 7, 14),
        yes("Q1", "dedupe", ["Model.Event.success", "Model.Event.success"]),
        answer("Q1", "paidFirst", 7, 14),
        answer("Q2", null, 7, 14),
        yes("Q2", "signature", ["Model.Event.forged"]),
        answer("Q2", "dedupe", 9, 18),
        answer("Q2", "paidFirst", 7, 14),
        yes("Q3", null, ["Model.Event.success"]),
        yes("Q3", "signature", ["Model.Event.success"]),
        yes("Q3", "dedupe", ["Model.Event.success"]),
        yes("Q3", "paidFirst", ["Model.Event.success"]),
      ],
    });
  });
});

test("each certificate is for its own module, machine and question, and passes the scan for generated files", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    await run(["order", "--components-dir", dir]);
    const machines: Readonly<Record<string, string>> = { all: "Model.machine", signature: "Model.without_signature", dedupe: "Model.without_dedupe", paidFirst: "Model.without_paidFirst" };
    const evidence = readEvidenceFile(component);
    for (const entry of evidence.ok && evidence.value !== null ? evidence.value.answers : []) {
      const text = readFileSync(join(component, entry.certificate), "utf8");
      const module = `Certs.${entry.question}_${entry.without ?? "all"}`;
      const statement = `Factory.Machine.${entry.answer === "no" ? "Never" : "Sometimes"} ${machines[entry.without ?? "all"]} Model.${entry.question}`;
      assert.equal(text.startsWith(`import Factory\nimport Model\n\nnamespace ${module}\n\n`), true, entry.certificate);
      assert.equal(text.endsWith(`\nend ${module}\n`), true, entry.certificate);
      assert.equal(text.includes(`theorem answer_${entry.answer} : ${statement} :=\n`), true, entry.certificate);
      assert.equal(text.includes(`theorem answer_${entry.answer === "no" ? "yes" : "no"} `), false, entry.certificate);
      assert.deepEqual(scanLean(text, "generated"), [], entry.certificate);
    }
  });
});

test("for the README's bell machine the tool writes the README's files", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("bell", dir);
    assert.equal((await run(["bell", "--components-dir", dir])).code, 0);
    assert.equal(readFileSync(join(component, "Certs", "Q1_all.lean"), "utf8"), readmeFile("Certs/Q1_all.lean"));
    assert.equal(readFileSync(join(component, "Certs", "Q1_once.lean"), "utf8"), readmeFile("Certs/Q1_once.lean"));
    assert.deepEqual(listFiles(component, "Certs"), ["Certs/Q1_all.lean", "Certs/Q1_once.lean", "Certs/Q2_all.lean", "Certs/Q2_once.lean"]);
  });
});

test("the lines say \"claims\", and no line says more than that", async () => {
  await withTempDir(async (dir) => {
    for (const name of ["bell", "order", "grid", "till"] as const) {
      installFixture(name, dir);
      const outcome = await run([name, "--components-dir", dir]);
      assert.equal(outcome.code, 0);
      assert.equal(/proven|verified|guaranteed|PASS|checked by/i.test(outcome.stdout), false, outcome.stdout);
      const answers = outcome.stdout.split("\n").filter((line) => / Q\d /.test(line));
      assert.equal(answers.length > 0 && answers.every((line) => /^claims (no|yes) Q\d (all|without \w+): /.test(line)), true, outcome.stdout);
    }
  });
});

test("two runs give byte-identical files and the same lines", async () => {
  await withTempDir(async (dir) => {
    const first = installFixture("order", join(dir, "a"));
    const second = installFixture("order", join(dir, "b"));
    const one = await run(["order", "--components-dir", join(dir, "a")]);
    const two = await run(["order", "--components-dir", join(dir, "b")]);
    assert.deepEqual(one, two);
    assert.deepEqual(snapshot(first), snapshot(second));
    // A second run over its own output changes nothing and says the same.
    const again = await run(["order", "--components-dir", join(dir, "a")]);
    assert.deepEqual(again, one);
    assert.deepEqual(snapshot(first), snapshot(second));
  });
});

test("run from the command line under another clock, locale and folder, the files are still the same bytes", async () => {
  await withTempDir(async (dir) => {
    const here = installFixture("grid", join(dir, "a"));
    const there = installFixture("grid", join(dir, "b"));
    const path = process.env["PATH"] ?? "";
    const one = spawnSync(process.execPath, [EVIDENCE, "grid", "--components-dir", join(dir, "a")], { cwd: dir, encoding: "utf8", env: { PATH: path, TZ: "UTC", LC_ALL: "C" } });
    const two = spawnSync(process.execPath, [EVIDENCE, "grid", "--components-dir", join(dir, "b")], { cwd: import.meta.dirname, encoding: "utf8", env: { PATH: path, TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", FORCE_COLOR: "3" } });
    assert.deepEqual([one.status, one.stderr], [0, ""]);
    assert.deepEqual([two.status, two.stdout, two.stderr], [0, one.stdout, ""]);
    assert.equal(one.stdout.startsWith("claims no Q1 all: 4900 states, 9800 transitions (Certs/Q1_all.lean)\nEVIDENCE written for grid: 1 certificate under Certs/ and evidence.json\n"), true);
    assert.deepEqual(snapshot(here), snapshot(there));
    assert.equal(snapshot(here)["Certs/Q1_all.lean"]?.includes("noncomputable def cert_c3 "), true, "the grid is past the size for chunks");
  });
});

test("an unchanged certificate is not written again", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    await run(["order", "--components-dir", dir]);
    const before = statSync(join(component, "Certs", "Q1_all.lean")).mtimeMs;
    const edited = join(component, "Certs", "Q2_all.lean");
    writeFileSync(edited, "-- edited by hand\n");
    await run(["order", "--components-dir", dir]);
    assert.equal(statSync(join(component, "Certs", "Q1_all.lean")).mtimeMs, before);
    assert.equal(readFileSync(edited, "utf8").startsWith("import Factory\n"), true, "a certificate that was changed is written afresh");
  });
});

test("certificates left from an earlier run are removed, and nothing else in the folder is touched", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    mkdirSync(join(component, "Certs"));
    writeFileSync(join(component, "Certs", "Q9_all.lean"), "-- a question that was dropped\n");
    writeFileSync(join(component, "Certs", "Q1_retries.lean"), "-- a switch that was renamed\n");
    writeFileSync(join(component, "Certs", "notes.txt"), "not a certificate\n");
    writeFileSync(join(component, "Certs", "Extra.lean"), "-- not named like a certificate\n");
    writeFileSync(join(component, "Impl.lean"), "-- a writer's file\n");
    const outcome = await run(["order", "--components-dir", dir]);
    assert.equal(outcome.code, 0);
    assert.equal(outcome.stdout, `${ORDER_LINES}removed Certs/Q1_retries.lean (left from an earlier run)\nremoved Certs/Q9_all.lean (left from an earlier run)\n${ORDER_TAIL}${LAKEFILE_NOTE}`);
    assert.deepEqual(readdirSync(join(component, "Certs")).sort(), [...ORDER_CERTIFICATES.map((path) => path.slice("Certs/".length)), "Extra.lean", "notes.txt"].sort());
    assert.equal(readFileSync(join(component, "Impl.lean"), "utf8"), "-- a writer's file\n");
  });
});

test("when a question goes, its certificates go with the next run", async () => {
  await withTempDir(async (dir) => {
    const before = installFixture("bell", join(dir, "a"));
    await run(["bell", "--components-dir", join(dir, "a")]);
    // The component after Q2 was dropped, in a folder of its own: Node loads a module once per path,
    // so a second tools/model.ts at the first path would not be read.
    const model = JSON.parse(readFileSync(join(before, "model.json"), "utf8")) as { questions: unknown[] };
    const source = modelSource(`{ switches: ["once"], events: ["ring"], init: 0, step: (n, e, off) => Math.min(n + 1, off.has("once") ? 2 : 1), bad: { Q1: (n) => n >= 2 }, key: String, leanState: String, leanEvent: () => "Model.Event.ring" }`);
    const component = writeComponent(join(dir, "b"), "bell", JSON.stringify({ ...model, questions: model.questions.slice(0, 1) }), source);
    cpSync(join(before, "Certs"), join(component, "Certs"), { recursive: true });
    cpSync(join(before, "evidence.json"), join(component, "evidence.json"));

    const outcome = await run(["bell", "--components-dir", join(dir, "b")]);
    assert.equal(outcome.code, 0, outcome.stdout);
    assert.deepEqual(listFiles(component, "Certs"), ["Certs/Q1_all.lean", "Certs/Q1_once.lean"]);
    assert.equal(outcome.stdout.includes("removed Certs/Q2_all.lean (left from an earlier run)\nremoved Certs/Q2_once.lean (left from an earlier run)\n"), true);
    const evidence = readEvidenceFile(component);
    assert.deepEqual(evidence.ok && evidence.value?.answers.map((entry) => entry.certificate), ["Certs/Q1_all.lean", "Certs/Q1_once.lean"]);
  });
});

test("the note about lakefile.toml goes once the lakefile lists the certificates", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    await run(["order", "--components-dir", dir]);
    assert.equal(writeLakefile(component, "order", listComponentFiles(component, { frozen: [] }).files).ok, true);
    assert.deepEqual(await run(["order", "--components-dir", dir]), { code: 0, stdout: ORDER_LINES + ORDER_TAIL, stderr: "" });
  });
});

test("planted: when one answer is refused nothing is written, and the refusal names the answer", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("order", dir);
    await run(["order", "--components-dir", dir]);
    const before = snapshot(component);
    // Eight states are enough for every machine but the one without dedupe, which has nine.
    const outcome = await run(["order", "--max-states", "8", "--components-dir", dir]);
    assert.deepEqual(outcome, {
      code: 1,
      stdout:
        "FAIL Q2 without dedupe: more than 8 states can be reached and none of the first 8 is bad: no answer. Raise --max-states, or bound the model more tightly; Lean has to check every listed state\n" +
        "EVIDENCE not written: 1 of 12 answers refused\n",
      stderr: "",
    });
    assert.deepEqual(snapshot(component), before);
  });
});

test("planted: beyond the state limit a fresh component gets no file at all", async () => {
  await withTempDir(async (dir) => {
    const component = installFixture("grid", dir);
    const outcome = await run(["grid", "--max-states", "100", "--components-dir", dir]);
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stdout.endsWith("EVIDENCE not written: 1 of 1 answer refused\n"), true);
    assert.equal(existsSync(join(component, "Certs")), false);
    assert.equal(existsSync(join(component, "evidence.json")), false);
  });
});

test("planted: a model whose step throws for one machine refuses that machine's answers and writes nothing", async () => {
  await withTempDir(async (dir) => {
    const component = writeComponent(dir, "half", smallModelJson(["guard"]), modelSource(`{ switches: ["guard"], events: ["up"], init: 0, step: (n, e, off) => { if (off.has("guard")) throw new Error("no guard"); return n; }, bad: { Q1: () => false }, key: String, leanState: String, leanEvent: () => "Model.Event.up" }`));
    assert.deepEqual(await run(["half", "--components-dir", dir]), {
      code: 1,
      stdout: "FAIL Q1 without guard: tools/model.ts failed: no guard\nEVIDENCE not written: 1 of 2 answers refused\n",
      stderr: "",
    });
    assert.equal(existsSync(join(component, "Certs")), false);
  });
});

test("planted: nothing is written through a symlink or over a folder", async () => {
  await withTempDir(async (dir) => {
    const linked = installFixture("bell", join(dir, "a"));
    mkdirSync(join(dir, "elsewhere"));
    symlinkSync(join(dir, "elsewhere"), join(linked, "Certs"));
    const outcome = await run(["bell", "--components-dir", join(dir, "a")]);
    assert.equal(outcome.code, 1);
    assert.equal(outcome.stdout.includes("FAIL write Certs is not a folder; nothing was written\n"), true, outcome.stdout);
    assert.deepEqual(readdirSync(join(dir, "elsewhere")), []);
    assert.equal(existsSync(join(linked, "evidence.json")), false);

    const blocked = installFixture("bell", join(dir, "b"));
    mkdirSync(join(blocked, "evidence.json"));
    const second = await run(["bell", "--components-dir", join(dir, "b")]);
    assert.equal(second.code, 1);
    assert.equal(second.stdout.includes("FAIL write evidence.json is not a regular file; nothing was written over it\n"), true, second.stdout);
    assert.equal(second.stdout.includes("EVIDENCE written"), false);
  });
});

test("usage errors, a missing component and a component without a model exit 2", async () => {
  const usage = "usage: evidence.ts <component> [--max-states <n>] [--components-dir <dir>]\n";
  for (const argv of [[], ["a", "b"], ["order", "--max-states"], ["order", "--max-states", "-5"], ["order", "--question", "Q1"]]) {
    assert.deepEqual(await run(argv), { code: 2, stdout: "", stderr: usage }, argv.join(" "));
  }
  assert.equal(parseArgs(["order"])?.maxStates, 20_000);
  await withTempDir(async (dir) => {
    writeComponent(dir, "bare", null, null);
    assert.deepEqual(await run(["nowhere", "--components-dir", dir]), { code: 2, stdout: "", stderr: "evidence: no such component: nowhere\n" });
    assert.equal((await run(["bare", "--components-dir", dir])).code, 2);
    assert.equal((await run(["Not-A-Name", "--components-dir", dir])).code, 2);
  });
});
