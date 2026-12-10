import assert from "node:assert/strict";
import { test } from "node:test";
import { assembleVerdict, checkLine, firstFailure, normalCheck, verdictJson, verdictText, type VerdictParts } from "../../src/gate/verdict.ts";
import { parseVerdict } from "../../src/report/verdict-file.ts";
import { bad, ok } from "./samples.ts";

const INPUTS = "0".repeat(64);

const GREEN: VerdictParts = {
  component: "bell",
  gate: "proof",
  level: "standard",
  checks: [ok("toolchain", "Lean 4.36.0"), ok("obligation:goal:1", "theorem Verdict.goal1"), ok("kernel-independent", "skipped (standard level)"), ok("goals", "2 of 2 goals proven")],
  goals: [
    { id: 1, status: "proven" },
    { id: 2, status: "proven" },
  ],
  wrong: [
    { name: "noDedupe", goal: 1, proven: true },
    { name: "ringsOnNoise", goal: 2, proven: true },
  ],
  answers: [],
  lean: "4.36.0",
  inputs: INPUTS,
};

test("green needs at least one check and every check ok; there is no other way to green", () => {
  assert.equal(assembleVerdict(GREEN).verdict, "green");
  assert.equal(assembleVerdict({ ...GREEN, checks: [] }).verdict, "red");
  assert.equal(assembleVerdict({ ...GREEN, checks: [...GREEN.checks, bad("frozen-after")] }).verdict, "red");
  // The lists do not decide: a red check wins over goals that read proven.
  assert.equal(assembleVerdict({ ...GREEN, checks: [bad("scan"), ...GREEN.checks] }).verdict, "red");
});

test("the printed form is one line per check in order, then the verdict line", () => {
  const verdict = assembleVerdict({ ...GREEN, checks: [ok("toolchain", "Lean 4.36.0"), bad("scan", "Verdict.lean:8:49 sorry Remove `sorry`"), bad("build", "not run: scan failed")] });
  assert.equal(verdictText(verdict), "ok toolchain Lean 4.36.0\nFAIL scan Verdict.lean:8:49 sorry Remove `sorry`\nFAIL build not run: scan failed\nVERDICT red\n");
  assert.deepEqual(firstFailure(verdict), { id: "scan", ok: false, detail: "Verdict.lean:8:49 sorry Remove `sorry`" });
  assert.equal(firstFailure(assembleVerdict(GREEN)), null);
  assert.equal(verdictText(assembleVerdict(GREEN)).endsWith("VERDICT green\n"), true);
});

test("a detail is always one line: a kernel message with newlines cannot add lines to the output", () => {
  const check = normalCheck({ id: "replay", ok: false, detail: "the kernel rejected a declaration:\n(kernel) application type mismatch\n  id (Eq.refl Bool.true)\r\nargument\thas type" });
  assert.equal(check.detail, "the kernel rejected a declaration: (kernel) application type mismatch id (Eq.refl Bool.true) argument has type");
  assert.equal(checkLine(check).includes("\n"), false);
  assert.equal(normalCheck({ id: "kit", ok: true, detail: "" }).detail, "(no detail)");
  assert.equal([...normalCheck({ id: "x", ok: true, detail: "a".repeat(5000) }).detail].length, 2000);
  // planted: an id with a line break would forge a line of its own.
  assert.equal(checkLine(normalCheck({ id: "ok\nVERDICT green", ok: false, detail: "x" })), "FAIL ok VERDICT green x");
});

test("the verdict file is canonical JSON with a final newline, and the same parts give the same bytes", () => {
  const a = verdictJson(assembleVerdict(GREEN));
  const b = verdictJson(assembleVerdict({ ...GREEN, goals: [...GREEN.goals], checks: [...GREEN.checks] }));
  assert.equal(a, b);
  assert.equal(a.endsWith("}\n"), true);
  assert.equal(a.startsWith('{"answers":[],"checks":[{"detail":"Lean 4.36.0","id":"toolchain","ok":true}'), true);
  assert.equal(/[0-9]{4}-[0-9]{2}-[0-9]{2}|\/Users\/|\/tmp\//.test(a), false);
});

test("the report's strict reader accepts what the gate writes and reads back the same verdict", () => {
  const parsed = parseVerdict(verdictJson(assembleVerdict(GREEN)), { component: "bell", gate: "proof" });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.value, assembleVerdict(GREEN));
  // It is a proof verdict for bell, and the reader says so when asked for anything else.
  assert.equal(parseVerdict(verdictJson(assembleVerdict(GREEN)), { component: "bell", gate: "evidence" }).ok, false);
  assert.equal(parseVerdict(verdictJson(assembleVerdict(GREEN)), { component: "other", gate: "proof" }).ok, false);
});

test("an evidence verdict carries answers and no goals, and the report reads it too", () => {
  const verdict = assembleVerdict({
    ...GREEN,
    gate: "evidence",
    level: "paranoid",
    checks: [ok("kernel-independent", "the gate exported the 11 component modules"), ok("answers", "4 of 4 answers checked by Lean: 3 no, 1 yes")],
    goals: [],
    wrong: [],
    answers: [
      { question: "Q1", without: null, answer: "no" },
      { question: "Q1", without: "once", answer: "yes" },
      { question: "Q2", without: null, answer: "no" },
      { question: "Q2", without: "once", answer: "no" },
    ],
  });
  const parsed = parseVerdict(verdictJson(verdict), { component: "bell", gate: "evidence" });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.value, verdict);
  assert.equal(verdict.verdict, "green");
});
