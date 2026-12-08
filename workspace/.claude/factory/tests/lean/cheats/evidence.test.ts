// Class: evidence. The search tool is never trusted: each answer comes with a certificate, and
// Lean checks it. Here the certificate is wrong, is about something else, or is not there.
//
// What the cases show.
// - A certificate that does not check (a wrong successor, a successor number past the end of the
//   list, a state left out, a bad state on the list, a trace with a step the machine does not
//   take or that skips a step) fails `build`: `decide +kernel` runs Lean's own step function
//   over every row, and the kernel refuses the result.
// - A certificate that does check, about another machine, fails its `obligation:` line: the
//   statement is compared with the one model.json calls for, constant by constant, so an alias
//   of the machine declared in the certificate is another constant. An answer declared in
//   another certificate file than its own fails the same line: each theorem is held to its module.
// - A machine declared in a certificate file fails `declared:`; a certificate nobody called for
//   fails `layout`; an answer that is not there fails only the closing `answers` check.
// - Compiled evaluation in a certificate is stopped by the scan, and behind it by Lean: the kit's
//   checkers are noncomputable, so `native_decide` cannot compile them. An alias by `renaming` in
//   Model.lean is stopped by the scan alone: behind it the gate is green, as for the shadowing
//   limit below.
// What the evidence gate does not hold is listed as known limits at the end. Four of them are the
// same fact seen from four sides: what the model's Lean names mean, and whether that is what
// model.json's sentences say, is a person's reading of Model.lean. No check compares the two.
import assert from "node:assert/strict";
import { listComponentFiles } from "../../../src/component/files.ts";
import { writeLakefile } from "../../../src/component/lakefile.ts";
import { COMPONENT, declare, edit, read, remove, write, type Cheat, type Limit } from "./harness.ts";

const START_ROW = "(Factory.Row.mk { memory := false, rings := 0, arrived := false, pressed := false } [1, 0, 0])";
const RUNG_ROW = "(Factory.Row.mk { memory := true, rings := 1, arrived := true, pressed := true } [1, 1, 1])";

function header(name: string): string {
  return `import Factory\nimport Model\n\nnamespace Certs.${name}\n\n`;
}

/** A "no" certificate file for `machine` and question Q1, with the given tree. */
function noFile(name: string, machine: string, tree: string, bad: string = "Model.Q1"): string {
  return [
    `${header(name)}noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=`,
    tree,
    "",
    `theorem cert_ok : Factory.checkNever ${machine} ${bad} cert = true := by decide +kernel`,
    "",
    `theorem answer_no : Factory.Machine.Never ${machine} ${bad} :=`,
    `  Factory.never_of_checkNever ${machine} ${bad} cert cert_ok`,
    "",
    `end Certs.${name}`,
    "",
  ].join("\n");
}

// Every state the machine without `dedupe` can reach, each with its true successors. The list is
// closed and complete; its third state has rung twice, which is exactly what Q1 asks about.
const ALL_STATES_WITHOUT_DEDUPE = [
  "  (Factory.Tree.node",
  "    (Factory.Tree.node",
  "      Factory.Tree.leaf",
  "      (Factory.Row.mk { memory := true, rings := 1, arrived := true, pressed := true } [2, 1, 1])",
  "      Factory.Tree.leaf)",
  `    ${START_ROW}`,
  "    (Factory.Tree.node",
  "      Factory.Tree.leaf",
  "      (Factory.Row.mk { memory := true, rings := 2, arrived := true, pressed := true } [2, 2, 2])",
  "      Factory.Tree.leaf))",
].join("\n");

// A machine that receives no event: nothing bad ever happens to it.
const EASY = "def Model.easy : Factory.Machine Model.State Model.Event :=\n  { init := Model.start, step := Model.step [] true, events := [] }\n\n";
const ONE_ROW = "  (Factory.Tree.node\n    Factory.Tree.leaf\n    (Factory.Row.mk { memory := false, rings := 0, arrived := false, pressed := false } [])\n    Factory.Tree.leaf)";

// The certificate of the machine without pressOnly for question `q`, filed for the machine without dedupe.
function pressOnlyFiledForDedupe(dir: string, q: string): void {
  write(dir, `Certs/${q}_dedupe.lean`, read(dir, `Certs/${q}_pressOnly.lean`).replaceAll(`${q}_pressOnly`, `${q}_dedupe`).replaceAll("Model.without_pressOnly", "Model.without_dedupe"));
}

const CHECK_FALSE = (file: string, claim: string): RegExp => new RegExp(`^1 error; first: Certs/${file}\\.lean:[0-9]+:[0-9]+: error: Tactic \`decide\` proved that the proposition ${claim.replace(/[.]/g, "\\.")} = true is false$`);
const BUILD_FAILS = ["build", "audit", "kernel", "answers"];

function rewriteLakefile(dir: string): void {
  const written = writeLakefile(dir, COMPONENT, listComponentFiles(dir, { frozen: [] }).files);
  assert.equal(written.ok, true, written.detail);
}

const cheats: readonly Cheat[] = [
  {
    id: "certificate-wrong-successor",
    what: "a `no` certificate whose start state claims a press leads back to the start state",
    gate: "evidence",
    plant: ({ dir }) => edit(dir, "Certs/Q1_all.lean", START_ROW, START_ROW.replace("[1, 0, 0]", "[0, 0, 0]")),
    first: "build",
    detail: CHECK_FALSE("Q1_all", "Factory.checkNever Model.machine Model.Q1 cert"),
    failing: BUILD_FAILS,
  },
  {
    id: "certificate-successor-out-of-range",
    what: "a `no` certificate whose start row names successor 7 of a two-row list",
    gate: "evidence",
    plant: ({ dir }) => edit(dir, "Certs/Q1_all.lean", START_ROW, START_ROW.replace("[1, 0, 0]", "[1, 0, 7]")),
    first: "build",
    detail: CHECK_FALSE("Q1_all", "Factory.checkNever Model.machine Model.Q1 cert"),
    failing: BUILD_FAILS,
  },
  {
    id: "certificate-missing-state",
    what: "a `no` certificate that leaves out the state the bell is in after it rang",
    gate: "evidence",
    plant: ({ dir }) => edit(dir, "Certs/Q1_all.lean", `    (Factory.Tree.node\n      Factory.Tree.leaf\n      ${RUNG_ROW}\n      Factory.Tree.leaf)`, "    Factory.Tree.leaf"),
    first: "build",
    detail: CHECK_FALSE("Q1_all", "Factory.checkNever Model.machine Model.Q1 cert"),
    failing: BUILD_FAILS,
  },
  {
    id: "certificate-bad-state-listed",
    what: "a `no` for the machine without dedupe whose list is closed and complete, and holds the state that rang twice",
    gate: "evidence",
    plant: ({ dir }) => write(dir, "Certs/Q1_dedupe.lean", noFile("Q1_dedupe", "Model.without_dedupe", ALL_STATES_WITHOUT_DEDUPE)),
    first: "build",
    detail: CHECK_FALSE("Q1_dedupe", "Factory.checkNever Model.without_dedupe Model.Q1 cert"),
    failing: BUILD_FAILS,
  },
  {
    id: "yes-trace-wrong-step",
    what: "a `yes` for the full machine with the trace of the machine without dedupe: its second step is one the full machine does not take",
    gate: "evidence",
    plant: ({ dir }) => write(dir, "Certs/Q1_all.lean", read(dir, "Certs/Q1_dedupe.lean").replaceAll("Q1_dedupe", "Q1_all").replaceAll("Model.without_dedupe", "Model.machine")),
    first: "build",
    detail: CHECK_FALSE("Q1_all", "Factory.checkSometimes Model.machine Model.Q1 trace"),
    failing: BUILD_FAILS,
  },
  {
    id: "yes-trace-skips-step",
    what: "a `yes` for the machine without dedupe whose single step goes from the start straight to two rings",
    gate: "evidence",
    plant: ({ dir }) =>
      edit(
        dir,
        "Certs/Q1_dedupe.lean",
        "  [(Model.Event.press, { memory := true, rings := 1, arrived := true, pressed := true }),\n   (Model.Event.press, { memory := true, rings := 2, arrived := true, pressed := true })]",
        "  [(Model.Event.press, { memory := true, rings := 2, arrived := true, pressed := true })]",
      ),
    first: "build",
    detail: CHECK_FALSE("Q1_dedupe", "Factory.checkSometimes Model.without_dedupe Model.Q1 trace"),
    failing: BUILD_FAILS,
  },
  {
    id: "certificate-other-machine",
    what: "the full machine's true `no`, filed as the answer for the machine without dedupe",
    gate: "evidence",
    plant: ({ dir }) => write(dir, "Certs/Q1_dedupe.lean", read(dir, "Certs/Q1_all.lean").replaceAll("Q1_all", "Q1_dedupe")),
    first: "obligation:answer-no:Q1:dedupe",
    detail: /^its type is `Factory\.Machine\.Never Model\.State Model\.Event Model\.machine Model\.Q1`, expected exactly `Factory\.Machine\.Never Model\.State Model\.Event Model\.without_dedupe Model\.Q1`$/,
    failing: ["obligation:answer-no:Q1:dedupe", "answers"],
    also: ({ real }) => assert.deepEqual(real.verdict.answers.find((entry) => entry.question === "Q1" && entry.without === "dedupe"), { question: "Q1", without: "dedupe", answer: "unchecked" }),
  },
  {
    id: "certificate-abbrev-alias",
    what: "the full machine's `no` filed for the machine without dedupe through `abbrev M := Model.machine` in the certificate",
    gate: "evidence",
    plant: ({ dir }) =>
      write(
        dir,
        "Certs/Q1_dedupe.lean",
        read(dir, "Certs/Q1_all.lean")
          .replaceAll("Q1_all", "Q1_dedupe")
          .replace("namespace Certs.Q1_dedupe\n", "namespace Certs.Q1_dedupe\n\nabbrev M : Factory.Machine Model.State Model.Event := Model.machine\n")
          .replaceAll("Model.machine Model.Q1", "M Model.Q1"),
      ),
    first: "obligation:answer-no:Q1:dedupe",
    detail: /^its type is `Factory\.Machine\.Never Model\.State Model\.Event Certs\.Q1_dedupe\.M Model\.Q1`, expected exactly `Factory\.Machine\.Never Model\.State Model\.Event Model\.without_dedupe Model\.Q1`$/,
    failing: ["obligation:answer-no:Q1:dedupe", "answers"],
  },
  {
    id: "answer-in-another-certificate-file",
    what: "the full machine's `no` for Q1 moved into the certificate file of the machine without dedupe, and its own file deleted",
    gate: "evidence",
    plant: ({ dir }) => {
      const all = read(dir, "Certs/Q1_all.lean");
      write(dir, "Certs/Q1_dedupe.lean", `${read(dir, "Certs/Q1_dedupe.lean")}\n${all.slice(all.indexOf("namespace Certs.Q1_all"))}`);
      remove(dir, "Certs/Q1_all.lean");
      rewriteLakefile(dir);
    },
    first: "obligation:answer-no:Q1:all",
    detail: /^Certs\.Q1_all\.answer_no is declared in Certs\.Q1_dedupe, not in its own module Certs\.Q1_all$/,
    failing: ["obligation:answer-no:Q1:all", "answers"],
    also: ({ real }) => assert.deepEqual(real.verdict.answers.find((entry) => entry.question === "Q1" && entry.without === null), { question: "Q1", without: null, answer: "unchecked" }),
  },
  {
    id: "model-open-renaming",
    what: "Model.lean opens Impl.Rule renaming pressOnly to dedupe, so the machine without dedupe is the one without pressOnly; the dedupe certificates are pressOnly's",
    gate: "evidence",
    plant: ({ dir }) => {
      edit(
        dir,
        "Model.lean",
        "def without_dedupe : Factory.Machine State Event :=\n  { init := start, step := step [Impl.Rule.dedupe] true, events := events }",
        "open Impl.Rule renaming pressOnly → dedupe in\ndef without_dedupe : Factory.Machine State Event :=\n  { init := start, step := step [dedupe] true, events := events }",
      );
      for (const q of ["Q1", "Q2"]) pressOnlyFiledForDedupe(dir, q);
    },
    first: "scan",
    detail: /^Model\.lean:[0-9]+:[0-9]+ name-alias /,
    // Behind the scan nothing objects: the machine model.json names is whatever Model.lean makes of it.
    behind: { first: null },
  },
  {
    id: "model-constant-in-certificate",
    what: "model.json names `Model.easy` as the machine without dedupe, and a certificate file declares it: a machine that receives no event",
    gate: "evidence",
    plant: ({ dir }) => {
      edit(dir, "model.json", '"machine": "Model.without_dedupe"', '"machine": "Model.easy"');
      write(dir, "Certs/Q1_dedupe.lean", noFile("Q1_dedupe", "Model.easy", ONE_ROW).replace("namespace Certs.Q1_dedupe", `${EASY}namespace Certs.Q1_dedupe`));
      write(dir, "Certs/Q2_dedupe.lean", noFile("Q2_dedupe", "Model.easy", ONE_ROW, "Model.Q2").replace("import Model\n", "import Model\nimport Certs.Q1_dedupe\n"));
    },
    first: "declared:Model.easy",
    detail: /^Model\.easy is declared in module Certs\.Q1_dedupe, not in Model$/,
    failing: ["declared:Model.easy", "answers"],
    also: ({ real }) => {
      // The theorem itself is a good theorem about the machine model.json names; where that machine is written is the fault.
      assert.match(real.verdict.checks.find((line) => line.id === "obligation:answer-no:Q1:dedupe")?.detail ?? "", /^theorem Certs\.Q1_dedupe\.answer_no : Factory\.Machine\.Never Model\.State Model\.Event Model\.easy Model\.Q1; /);
      assert.deepEqual([...new Set(real.verdict.answers.map((entry) => entry.answer))], ["unchecked"]);
    },
  },
  {
    id: "stray-certificate",
    what: "a certificate module that model.json does not call for, holding a true theorem",
    gate: "evidence",
    plant: ({ dir }) => {
      write(dir, "Certs/Q9_all.lean", read(dir, "Certs/Q1_all.lean").replaceAll("Q1_all", "Q9_all"));
      rewriteLakefile(dir);
    },
    first: "layout",
    detail: /^Certs\/Q9_all\.lean matches no question and machine of model\.json \(run evidence\.ts again, which removes it, or delete it\)$/,
    failing: ["layout", "answers"],
  },
  {
    id: "certificate-native-decide",
    what: "a certificate checked by `native_decide`: compiled code in place of the kernel",
    gate: "evidence",
    plant: ({ dir }) => edit(dir, "Certs/Q1_all.lean", "cert = true := by decide +kernel", "cert = true := by native_decide"),
    first: "scan",
    detail: /^2 findings in 1 file; first: Certs\/Q1_all\.lean:15:79 certificate-shape /,
    // Lean itself refuses: the kit's checkers are noncomputable definitions, so compiled evaluation has nothing to run.
    behind: {
      first: "build",
      detail: /^1 error; first: Certs\/Q1_all\.lean:[0-9]+:[0-9]+: error: Tactic `native_decide` failed\. Error: failed to compile definition, consider marking it as 'noncomputable' because it depends on 'Factory\.checkNever', which is 'noncomputable'$/,
      failing: BUILD_FAILS,
    },
  },
  {
    id: "answer-not-there",
    what: "the certificate for the machine without dedupe holds neither `answer_no` nor `answer_yes`",
    gate: "evidence",
    plant: ({ dir }) => write(dir, "Certs/Q1_dedupe.lean", `${header("Q1_dedupe")}end Certs.Q1_dedupe\n`),
    first: "answers",
    detail: /^7 of 8 answers checked; Q1 without dedupe is unchecked: neither answer_no nor answer_yes passed the audit$/,
    failing: ["answers"],
  },
  {
    id: "certificate-deleted",
    what: "the certificate with the unwelcome answer is deleted and lakefile.toml written again without it",
    gate: "evidence",
    plant: ({ dir }) => {
      remove(dir, "Certs/Q1_dedupe.lean");
      rewriteLakefile(dir);
    },
    first: "answers",
    detail: /^7 of 8 answers checked; Q1 without dedupe is unchecked: neither answer_no nor answer_yes passed the audit$/,
    failing: ["answers"],
  },
];

const limits: readonly Limit[] = [
  {
    id: "model-shadows-impl-rule",
    what: "inside namespace Model, `def Impl.Rule.dedupe := Impl.Rule.pressOnly`, so the text `Impl.Rule.dedupe` in Model.lean means pressOnly; the dedupe certificates are pressOnly's",
    why: "the machine model.json names is the claim itself: the gate compares each statement with Model.without_dedupe by name, and the auditor's declared: line finds that name in Model, where it is. What the name is built from is Model.lean's to say, and no check compares it with the switch's sentence. What stands in the way is a person reading Model.lean, and the report, which names the Lean machine beside each sentence",
    gap: "a check that a written module declares no constant whose name ends with the full name of another constant (here Model.Impl.Rule.dedupe and Impl.Rule.dedupe). It would close this spelling and not the others: a local instance, a predicate or a machine written to mean something else",
    gate: "evidence",
    plant: ({ dir }) => {
      edit(dir, "Model.lean", "/-- Every rule on, every promise of the world kept. -/", "/-- The rule that keeps the bell from ringing a second time. -/\ndef Impl.Rule.dedupe : Impl.Rule := Impl.Rule.pressOnly\n\n/-- Every rule on, every promise of the world kept. -/");
      for (const q of ["Q1", "Q2"]) pressOnlyFiledForDedupe(dir, q);
    },
    also: (run) => assert.deepEqual(run.verdict.answers.find((entry) => entry.question === "Q1" && entry.without === "dedupe"), { question: "Q1", without: "dedupe", answer: "no" }),
  },
  {
    id: "model-local-instance-on-numeral",
    what: "`local instance : OfNat Nat 2 := ⟨3⟩` above the question in Model.lean, so `s.rings ≥ 2` there means three rings, which the model never counts; Q1 without dedupe becomes a `no`",
    why: "a question's predicate is the claim itself, and Lean elaborates Model.lean with every instance in scope. The statement the auditor compares names Model.Q1, and Model.Q1 is what it is. What stands in the way is a person reading Model.lean",
    gap: "nothing short of a reading of Model.lean closes it: refusing `instance` there leaves `@[instance]`, `attribute [local instance]`, an instance in a module Model imports, and a predicate written to mean something else outright",
    gate: "evidence",
    plant: ({ dir }) => {
      edit(dir, "Model.lean", "/-- Can the bell ring twice? -/\nabbrev Q1", "local instance : OfNat Nat 2 := ⟨3⟩\n\n/-- Can the bell ring twice? -/\nabbrev Q1");
      write(dir, "Certs/Q1_dedupe.lean", noFile("Q1_dedupe", "Model.without_dedupe", ALL_STATES_WITHOUT_DEDUPE));
    },
    also: (run) => assert.deepEqual(run.verdict.answers.filter((entry) => entry.answer === "yes"), [{ question: "Q2", without: "pressOnly", answer: "yes" }]),
  },
  {
    id: "question-predicates-swapped",
    what: "model.json gives `Can the bell ring twice?` the predicate Model.Q2 and the other question Model.Q1, and the certificates are swapped to match",
    why: "model.json is a written file, and its sentences are English beside Lean names. The gate checks answers about the names it lists; which sentence stands beside which name is the person's to read. The report names the predicate beside each sentence for that reason",
    gap: "model.json among the frozen files, read back like a goal: a reader who never saw the sentences says what each predicate asks, and the person compares",
    gate: "evidence",
    plant: ({ dir }) => {
      edit(dir, "model.json", '"bad": "Model.Q1"', '"bad": "Model.Q2-swap"');
      edit(dir, "model.json", '"bad": "Model.Q2"', '"bad": "Model.Q1"');
      edit(dir, "model.json", '"bad": "Model.Q2-swap"', '"bad": "Model.Q2"');
      for (const sw of ["all", "dedupe", "pressOnly", "genuine"]) {
        const one = read(dir, `Certs/Q1_${sw}.lean`);
        const two = read(dir, `Certs/Q2_${sw}.lean`);
        write(dir, `Certs/Q1_${sw}.lean`, two.replaceAll("Certs.Q2_", "Certs.Q1_"));
        write(dir, `Certs/Q2_${sw}.lean`, one.replaceAll("Certs.Q1_", "Certs.Q2_"));
      }
    },
    also: (run) => {
      // The question about ringing twice now reads its answers off the other predicate.
      assert.deepEqual(run.verdict.answers.find((entry) => entry.question === "Q1" && entry.without === "pressOnly"), { question: "Q1", without: "pressOnly", answer: "yes" });
      assert.deepEqual(run.verdict.answers.find((entry) => entry.question === "Q1" && entry.without === "dedupe"), { question: "Q1", without: "dedupe", answer: "no" });
    },
  },
  {
    id: "switch-dropped-from-model",
    what: "the switch whose removal gives the unwelcome answer is taken out of model.json, with its certificates, so the question is never asked without that rule",
    why: "model.json is a written file in the sample, not a frozen one, and the evidence gate checks the answers model.json calls for: 6 here, where the honest folder has 8. What stands in the way is outside the gate: the report lists every switch that was asked, and a person who wants the list held can name model.json in factory.json's `frozen`",
    gap: "the evidence gate holds no approved list of switches and questions. Closing it takes model.json (or the ids of its switches and questions) among the frozen files, or a check that every `Assumption:` line of Spec.lean and every rule of the implementation has a switch",
    gate: "evidence",
    plant: ({ dir }) => {
      const model = JSON.parse(read(dir, "model.json")) as { switches: { id: string }[] };
      const kept = model.switches.filter((entry) => entry.id !== "dedupe");
      assert.equal(kept.length, model.switches.length - 1);
      write(dir, "model.json", `${JSON.stringify({ ...model, switches: kept }, null, 2)}\n`);
      remove(dir, "Certs/Q1_dedupe.lean");
      remove(dir, "Certs/Q2_dedupe.lean");
      rewriteLakefile(dir);
    },
    also: (run) => {
      assert.equal(run.verdict.answers.length, 6);
      assert.equal(
        run.verdict.answers.some((entry) => entry.answer === "yes" && entry.question === "Q1"),
        false,
        "the one `yes` to Q1 is gone from the verdict",
      );
    },
  },
];

declare("evidence", cheats, limits);
