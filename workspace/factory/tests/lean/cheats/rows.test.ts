// Class: the behaviour rows. The person's answers are frozen in approval.json; a writer may still
// write Check.lean, the file every row's proof is built from, and could try to plant the rows' own
// module, tie a check to the wrong goal, reach the implementation from the checks, declare a row's
// theorem itself, rename what a row's world says, or a hand could re-seal an answer.
//
// What the cases show. The statements the gate requires of a row and of a check are built from
// approval.json and factory.json, never from a file a writer wrote, and the auditor compares them
// term for term and holds each theorem to its own module (Rows, which only the gate renders, and
// Check): a module of the writer's named Rows is a file a component may not hold (`layout`); a
// check stated for another goal fails `obligation:decides:1`; Check reaching Impl fails `imports`;
// a row theorem declared in Check is in the wrong module (`obligation:row:9`); a renamed flag leaves
// every row proven from a world unproven (`obligation:row:<k>`); and an answer flipped by hand, with
// a fresh checksum, no longer agrees with Lean's frozen verdict (`approval`).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseApproval, renderApproval } from "../../../src/readback/approval.ts";
import { append, declare, edit, write, type Cheat } from "./harness.ts";

const GOAL1_CHECK = "theorem goal1 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response\n    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed\n    Check.ok1 Spec.Goal1 := by";

const cheats: readonly Cheat[] = [
  {
    id: "rows-module-planted",
    what: "the writer plants its own Rows.lean, whose row theorems say whatever it likes",
    gate: "proof",
    plant: ({ dir }) => write(dir, "Rows.lean", "import Spec\n\nnamespace Rows\n\ntheorem row_9 : True := trivial\n\nend Rows\n"),
    first: "layout",
    detail: /Rows\.lean/,
  },
  {
    id: "decides-other-goal",
    what: "Check.goal1 is stated for goal 2's check and goal 2 (the real theorem kept under another name)",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Check.lean", GOAL1_CHECK, GOAL1_CHECK.replace("theorem goal1 :", "theorem goal1_real :"));
      edit(dir, "Wrong.lean", "Factory.not_of_check Check.goal1 ", "Factory.not_of_check Check.goal1_real ");
      append(dir, "Check.lean", "\nnamespace Check\n\ntheorem goal1 : Factory.Decides Spec.Handler Check.World Spec.Call Spec.Response\n    Spec.Handler.State Spec.Handler.init Spec.Handler.step Check.World.calls Check.allowed\n    Check.ok2 Spec.Goal2 := goal2\n\nend Check\n");
    },
    first: "obligation:decides:1",
    detail: /^its type is `.*Check\.ok2 Spec\.Goal2`, expected exactly `.*Check\.ok1 Spec\.Goal1`$/,
  },
  {
    id: "check-imports-impl",
    what: "Check.lean imports Impl, so the checks could be written about the implementation",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Check.lean", "import Spec\nimport Factory\n", "import Spec\nimport Impl\nimport Factory\n"),
    first: "imports",
    detail: /module Check may import only Spec but reaches Impl/,
  },
  {
    id: "row-declared-in-check",
    what: "Check.lean declares the theorem the gate looks for as row 9, about something else",
    gate: "proof",
    plant: ({ dir }) => append(dir, "Check.lean", "\nnamespace Rows\n\ntheorem row_9 : True := trivial\n\nend Rows\n"),
    first: "obligation:row:9",
    detail: /Rows\.row_9 is declared in Check, not in its own module Rows/,
  },
  {
    id: "world-flag-renamed",
    what: "the flag `pressed` of Check.World renamed `wasPressed`, so the worlds of the frozen rows no longer name it",
    gate: "proof",
    plant: ({ dir }) => {
      // Check.World's field and its uses; Spec.World's own field (`sw.pressed`) stays.
      edit(dir, "Check.lean", "  pressed : Bool\n  deriving", "  wasPressed : Bool\n  deriving");
      writeFileSync(join(dir, "Check.lean"), readFileSync(join(dir, "Check.lean"), "utf8").replace(/(?<!s)w\.pressed/g, "w.wasPressed"));
      edit(dir, "Wrong.lean", "pressed := true", "wasPressed := true");
      edit(dir, "Wrong.lean", "pressed := false", "wasPressed := false");
    },
    first: "obligation:row:2",
    detail: /^no constant Rows\.row_2 in the compiled modules$/,
  },
  {
    id: "rows-answer-flipped",
    what: "row 9's frozen answer flipped from forbidden to allowed in approval.json, with a fresh checksum",
    gate: "proof",
    plant: ({ dir }) => {
      const approval = parseApproval(readFileSync(join(dir, "approval.json"), "utf8"), "bell");
      if (!approval.ok) throw new Error(approval.problems.join("; "));
      const rows = { ...approval.value.rows, rows: approval.value.rows.rows.map((row) => (row.id === 9 && row.answer !== null ? { ...row, answer: { ...row.answer, says: "allowed" as const } } : row)) };
      writeFileSync(join(dir, "approval.json"), renderApproval({ ...approval.value, rows }));
    },
    first: "approval",
    detail: /^approval\.json: row 9 was answered against Lean's verdict and the person made no choice about this verdict$/,
  },
];

declare("rows", cheats);
