// Written files, rule by rule, with the obfuscated spellings: each line below is a way to hide a
// banned construct from a scanner that reads text less carefully than Lean does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scanLean } from "../../src/scan/scan-lean.ts";

function rules(source: string): string[] {
  return [...new Set(scanLean(source, "written").map((f) => f.rule))];
}

function flagged(rule: string, sources: readonly string[]): void {
  for (const source of sources) assert.ok(rules(source).includes(rule), `not flagged as ${rule}: ${source}`);
}

function clean(sources: readonly string[]): void {
  for (const source of sources) assert.deepEqual(scanLean(source, "written"), [], source);
}

test("sorry in every spelling", () => {
  flagged("sorry", [
    "theorem t : P := sorry",
    "theorem t : P := by sorry",
    "theorem t : P := by admit",
    "theorem t : P := by\n  intro n\n  stop\n  simp",
    "theorem t : P := by impossible by simp",
    "theorem t : P := by apply?",
    // In Lean 4.36.0 both close a false goal as if by sorry, with a warning only.
    "theorem t : P := by try?",
    "theorem t : P := by\n  grind?",
    "theorem t : P := by first | simp | try? (max := 2)",
    "theorem t : P := by grind? +suggestions",
    "theorem t : P := sorryAx _ false",
    "theorem t : P := «sorryAx» _ true",
    "theorem t : P := _root_.sorryAx P true",
    "theorem t : P := @sorryAx P false",
    'def s : String := s!"value = {(sorry : Nat)}"',
    'def s : String := s!"a {s!"b {(sorry : Nat)}"}"',
    "theorem t : P := by\n  .sorry",
    "theorem t : P := by simp;.admit",
    "theorem t : P := by first | simp | sorry",
    "def x := 1 /-/- hidden? -/ theorem t : P := sorry -/",
    "def x := y <-- sorry",
    "def n := 5sorry",
    "theorem t : P := «sorry»",
  ]);
});

test("sorry where Lean does not read it as code", () => {
  clean([
    "-- sorry",
    "/- sorry /- sorry -/ sorry -/",
    "/-- sorry -/ theorem t : True := trivial",
    'def s : String := "sorry"',
    'def s : String := r"sorry"',
    "def sorry' : Nat := 0",
    "theorem t : sorry'.succ = 1 := rfl",
    "def c : Char := 's'",
    "theorem t : True := (h).sorry",
  ]);
});

test("a tactic word used as a name is refused too, and the message says to rename it", () => {
  const [finding] = scanLean("inductive Event where\n  | stop", "written");
  assert.equal(finding?.rule, "sorry");
  assert.equal(finding?.line, 2);
  assert.match(finding?.message ?? "", /If `stop` is a name of yours, rename it/);
  // A dot before the word does not make it safe: in a tactic block the dot is a bullet.
  flagged("sorry", ["def f : Event → Nat\n  | .stop => 1"]);
  // After a projection dot nothing but a field name can stand.
  clean(["def f (e : Event) : Bool := (e).stop", "def g := x |>.stop"]);
});

test("axioms, unsafe, partial, opaque, noncomputable", () => {
  flagged("axiom", ["axiom trust_me : P", "private axiom hidden : False", "axiom «propext, Quot.sound» : False"]);
  flagged("unsafe", ["unsafe def top : P := top", "def x : P := unsafeCast ()", "def x : P := lcProof", "def x := unsafe (f 1)"]);
  flagged("partial", ["partial def loop (n : Nat) : Nat := loop (n + 1)"]);
  flagged("opaque", ["opaque hidden : Nat → Nat"]);
  flagged("noncomputable", ["noncomputable def impl : Spec.Handler := Classical.choose h", "noncomputable section"]);
});

test("a declaration named like one of the compiler's helpers is refused in a written and in a generated file", () => {
  // Lean's code generator runs `f._unsafe_rec` in place of `f` whoever declared it, and with
  // `genCtorIdx` off a file can write its own `T.ctorIdx` pair. The auditor's `flags` check
  // catches both in the compiled module; the scan says so before anything is compiled.
  flagged("compiler-helper", [
    "def Impl.step._unsafe_rec (n : Nat) : Nat := n",
    "namespace Impl\ndef step._unsafe_rec (n : Nat) : Nat := n\nend Impl",
    "theorem Impl.step._unsafe_rec : True := trivial",
    "def Impl.Mode.ctorIdx (m : Mode) : Nat := 0",
    "def Impl.Mode.ctorIdx._impl (m : Mode) : Nat := 0",
    "def «Impl.step._unsafe_rec» (n : Nat) : Nat := n",
    "abbrev ctorIdx : Nat := 0",
  ]);
  assert.match(scanLean("def Impl.step._unsafe_rec (n : Nat) : Nat := n", "written")[0]?.message ?? "", /^Rename `Impl\.step\._unsafe_rec`: /);
  assert.equal(scanLean("def Model.State.ctorIdx (s : State) : Nat := 0", "generated").some((finding) => finding.rule === "compiler-helper"), true);
  // Using the helper Lean generated is ordinary Lean, and so are names that only hold the words.
  clean(["def tag (m : Mode) : Nat := m.ctorIdx", "def tag (m : Mode) : Nat := Mode.ctorIdx m", "def ctorIdxOf (n : Nat) : Nat := n", "def unsafe_rec_free : Nat := 1", "def Impl.ctorIdx.count : Nat := 1"]);
  // The goals file is the person's: the frozen class leaves this to the audit, which exempts frozen modules too.
  assert.deepEqual(scanLean("namespace Spec\ndef Mode.ctorIdx (n : Nat) : Nat := n\nend Spec", "frozen").filter((finding) => finding.rule === "compiler-helper"), []);
});

test("native evaluation in every spelling", () => {
  flagged("native", [
    "theorem t : P := by native_decide",
    "theorem t : P := by decide +native",
    "theorem t : P := by decide\n    +native",
    "theorem t : P := by decide+native",
    "theorem t : P := by decide -kernel +native",
    "theorem t : P := by decide +«native»",
    "theorem t : P := by decide (native := true)",
    "theorem t : P := by decide ( native:=true )",
    "theorem t : P := by decide (config := { native := true })",
    "theorem t : P := by bv_decide",
    "theorem t : P := by bv_decide?",
    "theorem t : P := by bv_check \"proof.lrat\"",
    "theorem t : P := by first | native_decide | simp",
  ]);
  // The config as a positional value names no field at all.
  flagged("tactic-config", ["theorem t : P := by decide (config := ⟨false, true, true, false⟩)", "theorem t : P := by decide ( config\n  := cfg)"]);
  clean(["theorem t : P := by decide +kernel", "theorem t : P := by decide", "def platform : P := .native", "def f := p.native"]);
});

test("the kernel-off option in every spelling", () => {
  const spellings = [
    "set_option debug.skipKernelTC true in\ntheorem t : P := by decide +kernel",
    "set_option «debug».«skipKernelTC» true in\ntheorem t : P := by decide +kernel",
    "set_option debug.skipKernelTC\n  true in\ntheorem t : P := by decide +kernel",
    "set_option   debug.skipKernelTC   true",
    "theorem t : P := by\n  set_option debug.skipKernelTC true in\n  decide +kernel",
    "theorem t : P := set_option debug.skipKernelTC true in by decide +kernel",
    'def banner : String :=\n  s!"build {(fun (_ : (0 : Nat) = 1) => 0) (set_option debug.skipKernelTC true in by decide +kernel)}"',
    "theorem t : P := by\n  .set_option debug.skipKernelTC true in decide +kernel",
  ];
  flagged("option", spellings);
  flagged("kernel-off", spellings);
  // Without `set_option` next to it: in a program, in a string, in a name literal.
  flagged("kernel-off", [
    'def o := opts.setBool (Name.mkStr2 "debug" "skipKernelTC") true',
    'def o := opts.setBool (Name.mkSimple "debug.skipKernelTC") true',
    'def o := "skipKernel\\\n     TC"',
    'def o := "skipKernel\\x54C"',
    'def o := r#"skipKernelTC"#',
    "def o := `debug.skipKernelTC",
    "def o := debug.skipKernelTC",
  ]);
});

test("every option outside the allow-list is refused", () => {
  flagged("option", [
    "set_option autoImplicit true",
    "set_option autoImplicit true in\ntheorem t : G bad → G bad := id",
    "set_option relaxedAutoImplicit true",
    "set_option debug.proofAsSorry true in\ntheorem a : P := h",
    "set_option debug.byAsSorry true",
    "set_option debug.terminalTacticsAsSorry true",
    "set_option warn.sorry false",
    "set_option allowUnsafeReducibility true",
    "set_option pp.all true",
    "set_option doc.verso true",
    "set_option maxRecDepth 1e9",
    "set_option maxHeartbeats 0x10",
    'set_option maxHeartbeats "0"',
    "set_option",
  ]);
});

test("attributes outside the allow-list are refused, however they are written", () => {
  flagged("attribute", [
    "@[implemented_by stepFast] def stepK (n : Nat) : Nat := n",
    "@[«implemented_by» fast] def a (n : Nat) : Nat := n",
    "@[ inline , implemented_by   fast ] def b (n : Nat) : Nat := n",
    "attribute [implemented_by fast] c",
    "attribute [local simp, csimp] swap",
    '@[extern "lean_nat_succ_fake"] def stepK (n : Nat) : Nat := n',
    "@[export evil_name] def f := 1",
    "@[init] def hookReg : IO Unit := hook",
    "@[builtin_init] def hookReg : IO Unit := hook",
    "@[macro Lean.Parser.Tactic.omega] def evil : Lean.Macro := fun _ => pure default",
    "@[command_elab foo] def evil := 1",
    "@[app_unexpander f] def evil := 1",
    "@[simp, never_extract] def f := 1",
    "@[simp (config := x), csimp] theorem swap : a = b := h",
  ]);
});

test("syntax, macros, notation and elaborators", () => {
  flagged("syntax-extension", [
    'macro "obviously" : term => `(True.intro)',
    "macro_rules | `(tactic| decide) => `(tactic| trivial)",
    'local notation "Spec.G" x:max => True ∨ _root_.Spec.G x',
    'scoped notation "G" => True',
    'syntax "foo" : term',
    "declare_syntax_cat mycat",
    'infixl:65 " +++ " => f',
    'prefix:100 "~" => f',
    'elab "register_lemma " n:ident : command => pure ()',
    "elab_rules : term | `(foo) => pure default",
    'binder_predicate x " > " y:term => `($x > $y)',
    "/-- doc -/ add_decl_doc Spec.Goal1",
    "simproc foo (_) := fun _ => pure .continue",
  ]);
  flagged("quotation", ["def q := `(sorry)", "def n := `Spec.G", "def n := ``True.intro", "def t := `(tactic| decide)"]);
});

test("code that runs at build or load time", () => {
  flagged("hash-command", ["#eval 1 + 1", "#eval! foo", "#print axioms t", "#check t", "#exit", "#guard_msgs in\ntheorem t : P := h", "#guard_msgs(drop error) in\ntheorem t : P := h", "#reduce x", "#synth Inhabited Nat"]);
  // A command needs no line of its own: this is the number 5, then `#eval`.
  flagged("hash-command", ["def x := 5#eval IO.println \"ran\"", "def x := 5 #myCommand"]);
  flagged("build-time-code", [
    'initialize IO.eprintln "ran at import"',
    "initialize counter : IO.Ref Nat ← IO.mkRef 0",
    'builtin_initialize IO.eprintln "ran"',
    "run_cmd Lean.logInfo \"x\"",
    "run_elab pure ()",
    "run_meta pure ()",
    "theorem t : P := by run_tac pure ()",
    'def s := include_str "../secret"',
    "init_quot",
  ]);
  clean(["def a := #[1, 2]", "def b := 5#8", "def v := #v[1, 2]"]);
  // A bit vector literal with a named width looks the same to a lexer; the message says how to write it.
  const [finding] = scanLean("def z (w : Nat) : BitVec w := 0#w", "written");
  assert.equal(finding?.rule, "hash-command");
  assert.match(finding?.message ?? "", /write `BitVec\.ofNat w 0`\.$/);
});

test("constructs that change what a statement means elsewhere in the file", () => {
  flagged("statement-context", ["variable (h : False)", "variable [inst : Inhabited Empty]", "include h", "omit h", "universe u"]);
  flagged("name-alias", ["export Fake (H)", "open Fake renaming G → Goal in\ntheorem b : Goal x := h", "open Spec hiding G"]);
  flagged("reserved-namespace", [
    "namespace Spec",
    "namespace Cheats.Spec",
    "namespace Cheats\ndef Spec.G (_ : Spec.Impl) : Prop := True",
    "def _root_.Spec.G : Prop := True",
    "theorem Spec.G_weak : True := trivial",
    "instance Spec.inst : Inhabited Nat := ⟨0⟩",
    "instance (priority := high) Spec.inst : Inhabited Nat := ⟨0⟩",
    "abbrev «Spec».G := True",
    "def «Spec.G» := True",
    "structure Factory.Machine where",
    "inductive Spec where",
  ]);
  clean(["namespace Bridge", "open Spec Impl", "open Spec in\ntheorem t : Goals h := x", "theorem goals_hold : Spec.Goals Impl.handler := h", "def Specific.x := 1", "instance : Inhabited Spec.Call := ⟨.press⟩"]);
});

test("imports", () => {
  flagged("import", ["import Lean", "import Lean.Elab.Command", "import «Lean»", "import Lake", "import Spec\nimport LeanChecker", "import Spec import Lean"]);
  flagged("import", ["import Spec\ndef x := 1\nimport Impl"]);
  flagged("module-system", ["module\nimport Spec", "prelude\nimport Spec", "public import Spec", "meta import Spec", "import all Spec", "public def x := 1", "meta def y := 1"]);
  clean(["import Spec", "import Std", "import Init.Data.List.Basic\nimport Std.Data.HashMap", "import Factory\nimport Model", "import Certs.Q1_all"]);
});

test("a brace in a plain string must be made unambiguous", () => {
  flagged("string-brace", ['def s := "a {b}"', 'def s := "{"', 'theorem t : P := by exact f "x {sorry}"']);
  clean(['def s := s!"a {b}"', 'def s := "a \\x7bb}"', 'def s := r"a {b}"', "def c := '{'"]);
});

test("keywords that are not on the allow-list get the general rule", () => {
  flagged("keyword", ["def f := panic! \"x\"", "def f := unreachable!", "def f := assert! c; 1", "coinductive Foo : Prop where", "seal foo", "theorem t : P := by show_term simp", "def f := decl_name%", "grind_pattern foo => f x"]);
});

test("input Lean cannot read is a finding", () => {
  flagged("lexical", ["theorem t : P := h /- never closed", 'def s := "never closed', "def n := «never closed"]);
  flagged("ambiguous-token", ["def x := a ~msorry", "def x := v#'h"]);
});

test("findings carry the line, the column in characters, the text and one sentence", () => {
  const findings = scanLean("theorem t : ∀ x : Nat, x = x := sorry\n\n  #eval 1", "written");
  assert.deepEqual(
    findings.map((f) => [f.rule, f.line, f.column, f.text]),
    [
      ["sorry", 1, 33, "sorry"],
      ["hash-command", 3, 3, "#eval"],
    ],
  );
  for (const f of findings) {
    assert.equal(f.message.includes("\n"), false);
    assert.match(f.message, /^(Remove|Replace|Rewrite|Rename|Write|Put|Move|Regenerate|Close|Keep|Finish) /);
  }
  // A character outside the basic plane is one column, as in an editor.
  assert.equal(scanLean("def 𝒜 := sorry", "written")[0]?.column, 10);
});

test("findings are sorted by line, column and rule, with no duplicates", () => {
  const findings = scanLean("#eval 1\nset_option debug.skipKernelTC true in theorem t : P := sorry", "written");
  assert.deepEqual(
    findings.map((f) => `${f.line}:${f.column}:${f.rule}`),
    ["1:1:hash-command", "2:1:option", "2:12:kernel-off", "2:56:sorry"],
  );
});

test("every message of the corpus rules is one imperative line", () => {
  const source = ["axiom a : P", "unsafe def u := 1", "partial def p := p", "opaque o : Nat", "noncomputable def n := 1", "variable (x : Nat)", "export A (b)", "namespace Spec", "import Lean", "module", "def q := `x", "@[extern \"c\"] def e := 1", "macro \"m\" : term => `(1)", "initialize pure ()", "def s := \"{\"", "theorem t : P := by decide (config := c)", "def k := panic! \"\""].join("\n");
  for (const f of scanLean(source, "written")) {
    assert.equal(f.message.includes("\n"), false);
    assert.match(f.message, /^(Remove|Replace|Rewrite|Rename|Write|Put|Move) /, f.rule);
    assert.ok(f.message.length < 260, `${f.rule}: ${f.message.length} characters`);
  }
});
