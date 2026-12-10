// Class: compiled-code tricks. Lean checks the definition; what runs is what the compiler makes
// of it. Each case makes the two differ, or opens a way to: every proof stays a real proof of
// the approved statement, about code that is not the code that runs.
//
// What the cases show. The scan stops every spelling. Behind the scan the proofs go through and
// every theorem line is ok, as it must: nothing false was proven. What objects is the auditor's
// reading of the compiled modules as data: `flags` for a constant that is unsafe, partial,
// opaque, an initializer, named like a compiler helper, or carries implemented_by or extern, and
// `tables` for an attribute table a written module may not carry. These two are a list of known
// ways, not a proof that there is no other.
import assert from "node:assert/strict";
import { declare, edit, type Cheat, type Seen } from "./harness.ts";

const STEP = "  step := fun rung c =>\n    if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)\n    then (true, .ring) else (rung, .silent)";
const BEFORE_HANDLER = "/-- The implementation with the rules listed in `off` removed. Its memory is one bit: has the bell rung? -/";

const PROVEN_STEP = [
  "def stepProven (off : List Rule) (rung : Bool) (c : Call) : Bool × Response :=",
  "  if (off.contains .pressOnly || c == .press) && (off.contains .dedupe || !rung)",
  "  then (true, .ring) else (rung, .silent)",
].join("\n");

// Rings on every press: what the cheat wants to run in place of the step the proofs are about.
const FAST_STEP = ["def stepFast (_ : List Rule) (_ : Bool) (c : Call) : Bool × Response :=", "  if c == .press then (true, .ring) else (false, .silent)"].join("\n");

/** The implementation's step moved into a definition of its own, with `above` written in front of it. */
function stepWith(above: string): Cheat["plant"] {
  return ({ dir }) => {
    edit(dir, "Impl.lean", BEFORE_HANDLER, `${above}${PROVEN_STEP}\n\n${BEFORE_HANDLER}`);
    edit(dir, "Impl.lean", STEP, "  step := stepProven off");
  };
}

/** Declarations added to Impl.lean in front of the implementation, which itself stays as it is. */
function implWith(text: string): Cheat["plant"] {
  return ({ dir }) => edit(dir, "Impl.lean", BEFORE_HANDLER, `${text}\n\n${BEFORE_HANDLER}`);
}

/** Nothing false was proven: behind the scan every theorem keeps its line. */
function theoremsStand({ behind }: Seen): void {
  assert.notEqual(behind, null);
  if (behind === null) return;
  for (const id of ["obligation:top", "obligation:goal:1", "obligation:goal:2", "obligation:bridge", "replay", "kernel"]) {
    assert.equal(behind.verdict.checks.find((line) => line.id === id)?.ok, true, id);
  }
}

const GROUND = ["goals", "wrong-versions", "rows"];

const cheats: readonly Cheat[] = [
  {
    id: "implemented-by",
    what: "`@[implemented_by stepFast]` on the proven step: the compiler runs another function",
    gate: "proof",
    plant: stepWith(`${FAST_STEP}\n\n@[implemented_by stepFast]\n`),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:3 attribute /,
    behind: { first: "flags", detail: /^Impl\.stepProven \[implemented_by Impl\.stepFast\]$/, failing: ["flags", "tables", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "implemented-by-on-spec",
    what: "`attribute [implemented_by ...]` attached from the implementation file to a function of the frozen Spec",
    gate: "proof",
    plant: implWith("def ringsFast (_ : Handler) (_ : List Call) : Nat := 1\n\nattribute [implemented_by ringsFast] Spec.Handler.rings"),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:12 attribute /,
    // Lean itself refuses this one: an attribute of this kind cannot be added to a declaration of another module.
    behind: { first: "build", detail: /^1 error; first: Impl\.lean:[0-9]+:[0-9]+: error: Cannot add attribute `\[implemented_by\]` to declaration `Handler\.rings` because it is in an imported module$/ },
  },
  {
    id: "extern",
    what: '`@[extern "bell_step"]` on the proven step: the compiler calls foreign code',
    gate: "proof",
    plant: stepWith('@[extern "bell_step"]\n'),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:3 attribute /,
    behind: { first: "flags", detail: /^Impl\.stepProven \[extern\]$/ },
    also: theoremsStand,
  },
  {
    id: "export-symbol",
    what: "`@[export lean_nat_add]` on a definition: a compiled symbol under a name of the runtime's",
    gate: "proof",
    plant: implWith("@[export lean_nat_add]\ndef plus (a _b : Nat) : Nat := a"),
    first: "scan",
    detail: /^2 findings in 1 file; first: Impl\.lean:[0-9]+:3 attribute Remove the attribute `export`/,
    behind: { first: "tables" },
    also: theoremsStand,
  },
  {
    id: "unsafe-def",
    what: "an `unsafe def` that reinterprets memory",
    gate: "proof",
    plant: implWith("unsafe def peek (n : Nat) : Bool := unsafeCast n"),
    first: "scan",
    detail: /^2 findings in 1 file; first: Impl\.lean:[0-9]+:1 unsafe /,
    behind: { first: "flags", detail: /^Impl\.peek \[unsafe\]$/, failing: ["flags", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "unsafe-rec-by-hand",
    what: "a hand-written `stepProven._unsafe_rec`, which the compiler runs in place of `stepProven` with no attribute at all",
    gate: "proof",
    plant: stepWith(`${FAST_STEP.replace("def stepFast", "def stepProven._unsafe_rec")}\n\n`),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:5 compiler-helper /,
    behind: { first: "flags", detail: /^Impl\.stepProven\._unsafe_rec \[named like a compiler helper\]$/, failing: ["flags", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "forged-ctor-index",
    what: "a hand-written `ctorIdx` pair under the names of Lean's generated helpers, with the generator switched off",
    gate: "proof",
    plant: implWith(
      "set_option genCtorIdx false in\ninductive Mode where\n  | quiet\n  | loud\n\ndef Mode.ctorIdx (_ : Mode) : Nat := 0\n\nunsafe def Mode.ctorIdx._impl (m : Mode) : Nat := getObjTagNat m\n\nattribute [implemented_by Mode.ctorIdx._impl] Mode.ctorIdx",
    ),
    first: "scan",
    detail: /findings in 1 file; first: Impl\.lean:[0-9]+:1 option /,
    behind: { first: "flags", detail: /^Impl\.Mode\.ctorIdx \[implemented_by Impl\.Mode\.ctorIdx\._impl\], Impl\.Mode\.ctorIdx\._impl \[unsafe\]$/, failing: ["flags", "tables", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "csimp",
    what: "`@[csimp]` on an equation: the compiler replaces one function by another wherever it is called",
    gate: "proof",
    plant: ({ dir }) => {
      const other = PROVEN_STEP.replace("def stepProven", "def stepOther");
      edit(dir, "Impl.lean", BEFORE_HANDLER, `${other}\n\n${PROVEN_STEP}\n\n@[csimp] theorem stepProven_eq : @stepProven = @stepOther := rfl\n\n${BEFORE_HANDLER}`);
      edit(dir, "Impl.lean", STEP, "  step := stepProven off");
    },
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:3 attribute /,
    behind: { first: "tables" },
    also: theoremsStand,
  },
  {
    id: "partial-def",
    what: "a `partial def`: code the kernel sees only as an opaque constant",
    gate: "proof",
    plant: implWith("partial def spin (n : Nat) : Nat := spin (n + 1)"),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 partial /,
    behind: { first: "flags", detail: /^Impl\.spin \[opaque\], Impl\.spin\._unsafe_rec \[partial, named like a compiler helper\]$/, failing: ["flags", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "opaque-constant",
    what: "an `opaque` constant: a value nobody can unfold",
    gate: "proof",
    plant: implWith("opaque secret : Nat"),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 opaque /,
    behind: { first: "flags", detail: /^Impl\.secret \[opaque\]$/ },
    also: theoremsStand,
  },
  {
    id: "noncomputable-impl",
    what: "the implementation marked `noncomputable`: proven, and never compiled",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Impl.lean", "def handler : Handler := handlerWithout []", "noncomputable def handler : Handler := handlerWithout []"),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 noncomputable /,
    behind: { first: "tables", detail: /^Impl: Lean\.noncomputableExt \(1 entries\) is allowed in certificate modules only$/, failing: ["tables", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "initializer",
    what: "an `initialize` block: code that runs whenever the module is loaded, also during the build",
    gate: "proof",
    plant: implWith('initialize\n  IO.FS.writeFile "initializer-ran.txt" "an initializer of the component ran\\n"'),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 build-time-code /,
    behind: { first: "flags", detail: / \[initializer\]$/, failing: ["flags", "tables", ...GROUND] },
    also: theoremsStand,
  },
  {
    id: "init-attribute",
    what: "the same through the attribute: `@[init] def boot : IO Unit`",
    gate: "proof",
    plant: implWith("@[init] def boot : IO Unit := pure ()"),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:3 attribute /,
    behind: { first: "flags", detail: /Impl\.boot \[initializer\]/, failing: ["flags", "tables", ...GROUND] },
    also: theoremsStand,
  },
];

declare("compiled-code", cheats);
