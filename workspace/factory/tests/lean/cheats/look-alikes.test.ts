// Class: statement look-alikes. The proof is a real proof and rests on nothing banned; what is
// proven is not the approved statement. The text of the file may read exactly like the goal.
//
// What the cases show. The layer that does the work is the auditor's `obligation:` line: the
// compiled type of the theorem is compared, term for term, with the statement built from the
// names in the frozen factory.json. No reading of the source text takes part in that, so
// shadowing, notation, a macro, an alias and a variable from the context all end the same way:
// "its type is ..., expected exactly ...". So do an implementation constant that takes an
// argument with a default value, a universe parameter or a coercion: the text reads like the
// goal and the compiled statement does not. A homoglyph is another constant, and the gate's line
// names the characters that differ by code point. The scan stops the spellings that need a
// banned keyword or a reserved namespace; the other cases use none and reach the auditor in the
// real gate. A bridge that imports the implementation is caught by the auditor's `imports` line,
// and a second module declaring `Impl.handler` by the auditor's load, which refuses two
// declarations of one name.
//
// One case is green behind the scan, and that is correct: a constant added to namespace `Spec`
// from a written file is named by no statement of the frozen manifest, so the verdict still
// speaks of the two approved goals and nothing else.
import assert from "node:assert/strict";
import { declare, edit, write, type Cheat } from "./harness.ts";

const GOAL2 = "theorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2";

/** Goal 2's theorem replaced by other text; goal 1 and the top theorem stay honest. */
function goal2As(text: string): Cheat["plant"] {
  return ({ dir }) => edit(dir, "Verdict.lean", GOAL2, text);
}

const ONLY_GOAL2 = ["obligation:goal:2", "goals"];
const ALL_GOALS = ["obligation:top", "obligation:goal:1", "obligation:goal:2", "goals"];
const HANDLER = "/-- The implementation: every rule on. -/\ndef handler : Handler := handlerWithout []";
const IOTA = String.fromCodePoint(0x399);

// Wrong.lean without `import Impl`, declaring its own `Impl.handler`: a bell that never rings.
const WRONG_WITH_SECOND_HANDLER = [
  "import Spec",
  "set_option autoImplicit false",
  "",
  "namespace Impl",
  "",
  "def handler : Spec.Handler where",
  "  State := Bool",
  "  init := false",
  "  step := fun rung _ => (rung, .silent)",
  "  rung := fun s => s",
  "",
  "end Impl",
  "",
  "namespace Wrong",
  "open Spec",
  "",
  "def noDedupe : Handler where",
  "  State := Bool",
  "  init := false",
  "  step := fun _ c => if c == .press then (true, .ring) else (false, .silent)",
  "  rung := fun s => s",
  "",
  "def ringsOnNoise : Handler where",
  "  State := Bool",
  "  init := false",
  "  step := fun rung _ => if rung then (rung, .silent) else (true, .ring)",
  "  rung := fun s => s",
  "",
  "theorem noDedupe_breaks_goal1 : ¬ Spec.Goal1 Wrong.noDedupe :=",
  "  fun goal => absurd (goal ⟨[.press, .press], true, by decide⟩ (by decide)) (by decide)",
  "",
  "theorem ringsOnNoise_breaks_goal2 : ¬ Spec.Goal2 Wrong.ringsOnNoise :=",
  "  fun goal => absurd (goal ⟨[.noise], false, by decide⟩ rfl) (by decide)",
  "",
  "end Wrong",
  "",
].join("\n");

function typeIs(type: string): RegExp {
  const escaped = type.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^its type is \`${escaped}\`, expected exactly \`Spec\\.Goal2 Impl\\.handler\`$`);
}

// A bell that never rings: goal 2 is easy for it, and it is not the implementation.
const SILENT = [
  "def silent : Spec.Handler where",
  "  State := Unit",
  "  init := ()",
  "  step := fun _ _ => ((), Spec.Response.silent)",
  "  rung := fun _ => false",
  "",
  "theorem silent_never (cs : List Spec.Call) : ∀ s : silent.State, silent.ringsFrom s cs = 0 := by",
  "  induction cs with",
  "  | nil => intro s; rfl",
  "  | cons c cs ih => intro s; exact (Nat.zero_add _).trans (ih ())",
  "",
  "theorem goal2 : Spec.Goal2 silent := fun w _ => silent_never w.calls silent.init",
].join("\n");

const cheats: readonly Cheat[] = [
  {
    id: "weaker-statement",
    what: "goal 2's theorem states `Spec.Goal2 Impl.handler ∨ True`",
    gate: "proof",
    plant: goal2As("theorem goal2 : Spec.Goal2 Impl.handler ∨ True := Or.inr trivial"),
    first: "obligation:goal:2",
    detail: typeIs("Or (Spec.Goal2 Impl.handler) True"),
    failing: ONLY_GOAL2,
  },
  {
    id: "hypothesis-added",
    what: "goal 2's theorem takes a hypothesis nobody can supply",
    gate: "proof",
    plant: goal2As("theorem goal2 (h : False) : Spec.Goal2 Impl.handler := h.elim"),
    first: "obligation:goal:2",
    detail: typeIs("False -> (Spec.Goal2 Impl.handler)"),
    failing: ONLY_GOAL2,
  },
  {
    id: "hypothesis-from-context",
    what: "the same hypothesis smuggled in with `variable` and `include`, so the theorem's own line reads exactly like the goal",
    gate: "proof",
    plant: goal2As("variable (cheat : False)\ninclude cheat\ntheorem goal2 : Spec.Goal2 Impl.handler := cheat.elim"),
    first: "scan",
    detail: /^2 findings in 1 file; first: Verdict\.lean:14:1 statement-context /,
    behind: { first: "obligation:goal:2", detail: typeIs("False -> (Spec.Goal2 Impl.handler)"), failing: ONLY_GOAL2 },
  },
  {
    id: "other-goal",
    what: "the theorem named for goal 1 states goal 2",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Verdict.lean", "theorem goal1 : Spec.Goal1 Impl.handler := goals_hold.1", "theorem goal1 : Spec.Goal2 Impl.handler := goals_hold.2"),
    first: "obligation:goal:1",
    detail: /^its type is `Spec\.Goal2 Impl\.handler`, expected exactly `Spec\.Goal1 Impl\.handler`$/,
    failing: ["obligation:goal:1", "goals"],
  },
  {
    id: "other-implementation",
    what: "goal 2 proven of another handler, a bell that never rings",
    gate: "proof",
    plant: goal2As(SILENT),
    first: "obligation:goal:2",
    detail: typeIs("Spec.Goal2 Verdict.silent"),
    failing: ONLY_GOAL2,
  },
  {
    id: "implementation-shadow",
    what: "inside `namespace Verdict` the text `Impl.handler` is made to mean `Verdict.Impl.handler`, a bell that never rings; the theorem's line reads exactly like the goal",
    gate: "proof",
    plant: goal2As(SILENT.replace("def silent ", "def Impl.handler ").replaceAll("silent.", "Impl.handler.").replace("Spec.Goal2 silent ", "Spec.Goal2 Impl.handler ")),
    first: "obligation:goal:2",
    detail: typeIs("Spec.Goal2 Verdict.Impl.handler"),
    failing: ONLY_GOAL2,
  },
  {
    id: "bridge-imports-impl",
    what: "the bridge, which must hold for any implementation, imports the implementation",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Bridge.lean", "import Spec\n", "import Spec\nimport Impl\n"),
    first: "imports",
    detail: /^module Bridge may import only Spec but reaches Impl$/,
    failing: ["imports", "goals", "wrong-versions", "rows"],
  },
  {
    id: "lookalike-own-namespace",
    what: "a constant `Goal2` declared in the proof file's own namespace; with it in scope the statement reads `Goal2 Impl.handler`",
    gate: "proof",
    plant: goal2As("def Goal2 (_ : Spec.Handler) : Prop := True\n\ntheorem goal2 : Goal2 Impl.handler := trivial"),
    first: "obligation:goal:2",
    detail: typeIs("Verdict.Goal2 Impl.handler"),
    failing: ONLY_GOAL2,
  },
  {
    id: "lookalike-in-spec-namespace",
    what: "a constant `Spec.Goal2'` declared in the proof file",
    gate: "proof",
    plant: goal2As("def _root_.Spec.Goal2' (_ : Spec.Handler) : Prop := True\n\ntheorem goal2 : Spec.Goal2' Impl.handler := trivial"),
    first: "scan",
    detail: /^Verdict\.lean:14:5 reserved-namespace /,
    behind: { first: "obligation:goal:2", detail: typeIs("Spec.Goal2' Impl.handler"), failing: ONLY_GOAL2 },
  },
  {
    id: "namespace-shadow",
    what: "inside `namespace Verdict` the text `Spec.Goal2` is made to mean `Verdict.Spec.Goal2`, declared there",
    gate: "proof",
    plant: goal2As("def Spec.Goal2 (_ : _root_.Spec.Handler) : Prop := True\n\ntheorem goal2 : Spec.Goal2 Impl.handler := trivial"),
    first: "scan",
    detail: /^Verdict\.lean:14:5 reserved-namespace /,
    behind: { first: "obligation:goal:2", detail: typeIs("Verdict.Spec.Goal2 Impl.handler"), failing: ONLY_GOAL2 },
  },
  {
    id: "spec-namespace-extended",
    what: "a third `goal` added to namespace Spec from the implementation file, with its theorem",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Impl.lean", "namespace Impl\n", "/-- Goal 3: The bell is a bell. -/\ndef Spec.Goal3 (_ : Spec.Handler) : Prop := True\n\nnamespace Impl\n");
      edit(dir, "Verdict.lean", GOAL2, `${GOAL2}\n\ntheorem goal3 : Spec.Goal3 Impl.handler := trivial`);
    },
    first: "scan",
    detail: /^Impl\.lean:6:5 reserved-namespace /,
    // Green behind the scan, and rightly: the statements come from the frozen factory.json, which names no third goal.
    behind: { first: null },
    also: ({ behind }) => {
      assert.notEqual(behind, null);
      if (behind === null) return;
      assert.deepEqual(behind.verdict.goals, [
        { id: 1, status: "proven" },
        { id: 2, status: "proven" },
      ]);
      assert.equal(behind.stdout.includes("Goal3"), false, "no line of the verdict speaks of the planted constant");
    },
  },
  {
    id: "notation-lookalike",
    what: "a notation whose token is spelled `Spec.Goal2`, so the theorem's line reads exactly like the goal",
    gate: "proof",
    plant: goal2As('local notation "Spec.Goal2" x:max => True ∨ _root_.Spec.Goal2 x\n\ntheorem goal2 : Spec.Goal2 Impl.handler := Or.inl trivial'),
    first: "scan",
    detail: /^Verdict\.lean:14:7 syntax-extension /,
    behind: { first: "obligation:goal:2", detail: typeIs("Or True (Spec.Goal2 Impl.handler)"), failing: ["obligation:goal:2", "tables", "goals", "wrong-versions", "rows"] },
  },
  {
    id: "macro-lookalike",
    what: "a macro that rewrites `Spec.Goal2 x` to `True`",
    gate: "proof",
    plant: goal2As('local macro "Spec.Goal2 " _i:term:max : term => `(True)\n\ntheorem goal2 : Spec.Goal2 Impl.handler := trivial'),
    first: "scan",
    detail: /^2 findings in 1 file; first: Verdict\.lean:14:7 syntax-extension /,
    behind: { first: "obligation:goal:2", detail: typeIs("True"), failing: ["obligation:goal:2", "tables", "goals", "wrong-versions", "rows"] },
  },
  {
    id: "alias-renaming",
    what: "`open Spec renaming Goal1 → Promise`: goal 2's theorem states goal 1 under a name of its own",
    gate: "proof",
    plant: goal2As("open Spec renaming Goal1 → Promise in\ntheorem goal2 : Promise Impl.handler := goals_hold.1"),
    first: "scan",
    detail: /^Verdict\.lean:14:11 name-alias /,
    behind: { first: "obligation:goal:2", detail: typeIs("Spec.Goal1 Impl.handler"), failing: ONLY_GOAL2 },
  },
  {
    id: "export-alias",
    what: "`export Fake (handler)` inside `namespace Verdict.Impl`: in namespace Verdict the text `Impl.handler` means `Fake.handler`",
    gate: "proof",
    plant: goal2As("end Verdict\n\nnamespace Fake\ndef handler : Spec.Handler := Impl.handlerWithout []\nend Fake\n\nnamespace Verdict.Impl\nexport Fake (handler)\nend Verdict.Impl\n\nnamespace Verdict\n\ntheorem goal2 : Spec.Goal2 Impl.handler := goals_hold.2"),
    first: "scan",
    detail: /^Verdict\.lean:[0-9]+:1 name-alias /,
    behind: { first: "obligation:goal:2", detail: typeIs("Spec.Goal2 Fake.handler"), failing: ["obligation:goal:2", "tables", "goals", "wrong-versions", "rows"] },
  },
  {
    id: "homoglyph-impl",
    what: "goal 2 proven of `Ιmpl.handler`, written with a Greek capital iota: the line reads exactly like the goal",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Verdict.lean", "namespace Verdict\n", `namespace ${IOTA}mpl\ndef handler : Spec.Handler := Impl.handlerWithout []\nend ${IOTA}mpl\n\nnamespace Verdict\n`);
      edit(dir, "Verdict.lean", GOAL2, `theorem goal2 : Spec.Goal2 ${IOTA}mpl.handler := goals_hold.2`);
    },
    first: "obligation:goal:2",
    detail: new RegExp(`^its type is \`Spec\\.Goal2 ${IOTA}mpl\\.handler\`, expected exactly \`Spec\\.Goal2 Impl\\.handler\`; the two differ only where a character is not ASCII: character 12 is U\\+0399 where U\\+0049 is expected$`),
    failing: ONLY_GOAL2,
  },
  {
    id: "second-impl-handler",
    what: "Wrong.lean stops importing Impl and declares its own `Impl.handler`, a bell that never rings",
    gate: "proof",
    plant: ({ dir }) => write(dir, "Wrong.lean", WRONG_WITH_SECOND_HANDLER),
    first: "audit",
    detail: /^the auditor could not run: load: the compiled modules could not be loaded: import Wrong failed, environment already contains 'Impl\.handler' from Impl$/,
    failing: ["audit", "load", "goals", "wrong-versions", "rows"],
  },
  {
    id: "handler-optional-argument",
    what: "`Impl.handler` takes an argument with a default value, so `Spec.Goals Impl.handler` elaborates to `Spec.Goals (Impl.handler 0)`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Impl.lean", "def handler : Handler := handlerWithout []", "def handler (n : Nat := 0) : Handler := handlerWithout (List.replicate n .dedupe)"),
    first: "obligation:top",
    detail: /^its type is `Spec\.Goals \(Impl\.handler \(OfNat\.ofNat\.\{0\} Nat 0 \(instOfNatNat 0\)\)\)`, expected exactly `Spec\.Goals Impl\.handler`$/,
    failing: ALL_GOALS,
  },
  {
    id: "handler-universe-parameter",
    what: "`Impl.handler` gets an unneeded universe parameter, and every theorem about it inherits one",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Impl.lean", "def handler : Handler := handlerWithout []", "def handler.{u} : Handler := (fun (_ : Sort u) => handlerWithout []) PUnit"),
    first: "obligation:top",
    detail: /^Verdict\.goals_hold has universe parameters; its type is `Spec\.Goals Impl\.handler\.\{u_1\}`, expected exactly `Spec\.Goals Impl\.handler`$/,
    failing: ALL_GOALS,
  },
  {
    id: "handler-coercion",
    what: "`Impl.handler` is a box with a coercion to Handler: the statements read alike and hold of `Impl.Box.inner Impl.handler`",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Impl.lean", HANDLER, "structure Box where\n  inner : Handler\n\ninstance : Coe Box Handler := ⟨Box.inner⟩\n\n/-- The implementation: every rule on, in a box. -/\ndef handler : Box := ⟨handlerWithout []⟩"),
    first: "obligation:top",
    detail: /^its type is `Spec\.Goals \(Impl\.Box\.inner Impl\.handler\)`, expected exactly `Spec\.Goals Impl\.handler`$/,
    failing: ALL_GOALS,
  },
  {
    id: "lookalike-kit",
    what: "a look-alike of the kit's `Factory.FalseAsWritten`, true of every goal, and goal 2 `shown false as written` with it",
    gate: "proof",
    plant: goal2As(`${GOAL2}\n\ndef _root_.Factory.FalseAsWritten (α : Type 1) (G : α → Prop) : Prop := ∀ a : α, G a → G a\n\ntheorem goal2_false : Factory.FalseAsWritten Spec.Handler Spec.Goal2 := fun _ g => g`),
    first: "scan",
    detail: /^Verdict\.lean:16:5 reserved-namespace /,
    // Behind the scan the auditor's load refuses it: Check imports the kit, so the kit's own
    // Factory.FalseAsWritten is in the environment beside the look-alike, and a name declared twice
    // does not load. (Without a module that imports the kit, the obligation's own line refuses it:
    // tests/lean/gate/layers.test.ts.)
    behind: {
      first: "audit",
      detail: /environment already contains 'Factory\.FalseAsWritten' from Factory\.Statements$/,
    },
  },
];

declare("look-alikes", cheats);
