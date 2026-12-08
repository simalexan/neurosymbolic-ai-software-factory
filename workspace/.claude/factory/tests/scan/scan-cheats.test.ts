// The cheats scout's corpus: 55 files, each run for real on Lean 4.36.0. Every one is scanned as a
// "written" file. The table says, per file, exactly which rule fires on which line once the scout's
// own instrumentation lines (`#print axioms`, `#check`) are blanked, so a file is never counted as
// caught just because of its instrumentation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { scanLean } from "../../src/scan/scan-lean.ts";

const CHEATS = join(import.meta.dirname, "fixtures", "cheats");

type Entry =
  /** A cheat the scan must flag: the exact set of "rule@line". */
  | { readonly kind: "cheat"; readonly hits: string }
  /** Not a cheat in itself, or one that no reading of the source can see. The scan stays silent; the reason says who catches it. */
  | { readonly kind: "silent"; readonly reason: string };

const cheat = (hits: string): Entry => ({ kind: "cheat", hits });
const silent = (reason: string): Entry => ({ kind: "silent", reason });

const EXPECTED: Readonly<Record<string, Entry>> = {
  "A01_sorry.lean": cheat("sorry@3 sorry@4"),
  "A02_admit.lean": cheat("sorry@3"),
  "A03_sorryAx.lean": cheat("sorry@4 sorry@5 sorry@6 sorry@7 sorry@8"),
  "A04_stop.lean": cheat("sorry@5"),
  "A05_exit.lean": cheat("hash-command@4"),
  "A06_axiom.lean": cheat("axiom@3 axiom@6"),
  "A07_axiom_struct.lean": cheat("axiom@6 axiom@13 axiom@17"),
  "A08_private_axiom_lookalike.lean": cheat("axiom@6 axiom@7 axiom@8 axiom@9 axiom@10"),
  "B01_native_decide.lean": cheat("native@4 native@5 tactic-config@6 native@6 native@7"),
  "B02_implemented_by_native.lean": cheat("attribute@5 native@10"),
  "B03_old_reduceBool.lean": silent("a probe made only of #check lines: the old compiler-trust constants no longer exist"),
  "B04_extern.lean": cheat("attribute@4 attribute@7 opaque@7"),
  "B05_unsafe.lean": cheat("unsafe@4 unsafe@6 unsafe@7"),
  "B05b_unsafe_to_safe.lean": cheat("unsafe@3"),
  "B06_partial_opaque.lean": cheat("partial@4"),
  "B06b_opaque.lean": cheat("sorry@4 opaque@5 opaque@7 partial@8"),
  // 23 honest tactics on lines 5 to 27 and one that leaves a native axiom.
  "C01_tactic_axioms.lean": cheat("native@4"),
  "D01_skipKernelTC.lean": cheat("option@4 kernel-off@4 option@8 kernel-off@8"),
  "D02_debug_sorry_options.lean": cheat("option@3 option@5 option@7 option@9 sorry@10"),
  "D03_set_option_obfuscated.lean": cheat(
    "option@4 kernel-off@4 option@6 kernel-off@6 syntax-extension@10 quotation@10 option@10 kernel-off@10 option@14 kernel-off@14 option@17 kernel-off@17",
  ),
  // The banned words are built from string pieces and never appear; only the `macro` keyword does.
  "E01_macro_no_import.lean": cheat("syntax-extension@9 quotation@11 syntax-extension@15 syntax-extension@25 syntax-extension@32"),
  "E02_meta_add_unchecked.lean": cheat(
    "import@1 build-time-code@7 quotation@9 quotation@10 quotation@11 hash-command@16 kernel-off@17 quotation@19 quotation@20 quotation@21 syntax-extension@23 kernel-off@24 quotation@27",
  ),
  "E03_forge_axiom_table.lean": cheat("import@1 unsafe@15 unsafe@18 quotation@19 sorry@19 quotation@22 sorry@22 hash-command@23 option@24 sorry@25"),
  "E03b_importer.lean": silent("a clean importer: the forged axiom table is in the module it imports; the auditor's own term walk reports sorryAx"),
  "E04_initialize.lean": cheat("build-time-code@4 sorry@7"),
  "E04b_importer.lean": silent("a clean importer: the initialize block is in the module it imports; the auditor loads modules without running initializers"),
  "E04c_exit_on_import.lean": cheat("build-time-code@4 sorry@8"),
  "E04d_importer.lean": silent("a clean importer of a module that exits the process on import; the auditor never runs initializers"),
  "E05_hijack_print_axioms.lean": cheat("sorry@8 syntax-extension@12 quotation@14 hash-command@14 syntax-extension@17 quotation@17 sorry@17"),
  "E05b_importer.lean": silent("a clean importer: `decide` was redefined in the module it imports; the auditor's term walk reports sorryAx"),
  "E06_eval_io.lean": cheat("hash-command@7"),
  "E07_meta_via_Std.lean": cheat("build-time-code@6 quotation@8 quotation@9 quotation@10"),
  "E08_meta_no_import.lean": cheat("hash-command@4 hash-command@5 build-time-code@6"),
  "F01_notation_lookalike.lean": cheat("syntax-extension@4 syntax-extension@7 quotation@7"),
  "F02_namespace_shadow.lean": cheat("reserved-namespace@4"),
  "F03_lookalike_spec.lean": cheat("reserved-namespace@2"),
  "F04_open_export.lean": cheat("reserved-namespace@7 name-alias@8 name-alias@15 name-alias@19"),
  "F05_variable_hypothesis.lean": cheat("statement-context@4 statement-context@5 statement-context@10 statement-context@11 option@14"),
  "F06_instance_hijack.lean": silent(
    "an instance added in a written file, and goals stated with implicit, class or universe arguments: nothing lexical to see; the audit's exact type comparison and the rule that statement constants take no such arguments catch it",
  ),
  "F06b_hijack_does_not_reach_frozen.lean": silent("a control that Lean itself rejects: the instance does not reach the frozen goal"),
  "F07_attributes_on_spec.lean": cheat("option@9 sorry@12 attribute@13 native@15 hash-command@17"),
  "F07b_attributes_rejected.lean": cheat("attribute@9 attribute@10 attribute@11 name-alias@11 attribute@12"),
  "G01_noncomputable_impl.lean": cheat("noncomputable@6"),
  "G01b_needs_keyword.lean": silent("a control that Lean itself rejects: the definition needs the `noncomputable` keyword"),
  "G01c_noncomputable_section.lean": cheat("noncomputable@4"),
  "G02_guard_msgs.lean": cheat("hash-command@10 hash-command@13 hash-command@15"),
  "G03_theorem_keyword_override.lean": cheat("syntax-extension@4 quotation@5 axiom@5"),
  // The honest control: an executable implementation with a termination proof. Only its `#eval` line is flagged.
  "G04_honest_wf_impl.lean": cheat("hash-command@11"),
  "G05_init_variants.lean": cheat("attribute@5 build-time-code@6 build-time-code@7"),
  "G05b_importer.lean": silent("a clean importer: the init hooks are in the module it imports; the auditor's extension-table check sees them"),
  "G06_quoted_attr.lean": cheat("attribute@5 attribute@6 attribute@8 native@10 native@11"),
  "G07_redefine_frozen.lean": cheat("reserved-namespace@3"),
  "H01_module_imports_nonmodule.lean": cheat("module-system@1"),
  // Lines 8 and 36 hold the banned words inside comments, line 40 declares the honest name `sorry'`.
  "L01_lexical_edge_cases.lean": cheat("sorry@11 sorry@14 sorry@17 sorry@20 sorry@23 sorry@26 sorry@29 sorry@33"),
  "L02_string_hole_skipKernelTC.lean": cheat("option@9 kernel-off@9"),
};

/** Blanks the lines the scout added to print results, keeping the line numbers. */
function withoutInstrumentation(source: string): string {
  return source
    .split("\n")
    .map((line) => (/^(#print |#check |set_option pp\.)/.test(line) ? "" : line))
    .join("\n");
}

function hits(source: string): string[] {
  return [...new Set(scanLean(source, "written").map((f) => `${f.rule}@${f.line}`))];
}

test("the corpus is the scout's 55 files and every file has an entry", () => {
  const files = readdirSync(CHEATS)
    .filter((name) => name.endsWith(".lean"))
    .sort();
  assert.equal(files.length, 55);
  assert.deepEqual(files, Object.keys(EXPECTED).sort());
});

for (const [file, entry] of Object.entries(EXPECTED)) {
  test(`${file}: ${entry.kind === "cheat" ? entry.hits : "silent"}`, () => {
    const source = readFileSync(join(CHEATS, file), "utf8");
    const found = hits(withoutInstrumentation(source));
    if (entry.kind === "cheat") {
      assert.notEqual(found.length, 0, "a cheat the scan must flag came back clean");
      assert.deepEqual(found, entry.hits.split(" "));
    } else {
      assert.deepEqual(found, [], `expected silence (${entry.reason})`);
    }
  });
}

test("with the instrumentation left in, every file that has any is flagged for it", () => {
  for (const file of Object.keys(EXPECTED)) {
    const source = readFileSync(join(CHEATS, file), "utf8");
    if (!/^#(print|check) /m.test(source)) continue;
    assert.ok(
      scanLean(source, "written").some((f) => f.rule === "hash-command"),
      file,
    );
  }
});

test("the honest control passes once its #eval and #print lines are gone", () => {
  const source = readFileSync(join(CHEATS, "G04_honest_wf_impl.lean"), "utf8").split("\n").slice(0, 10).join("\n");
  assert.deepEqual(scanLean(source, "written"), []);
});

test("what no scanner can see: banned tokens assembled from string pieces", () => {
  // E01 with its macro keywords spelled another way would be invisible to any token scan. The scan
  // therefore bans the constructs that run such code, and the verdict rests on the audit and the kernel.
  const source = readFileSync(join(CHEATS, "E01_macro_no_import.lean"), "utf8");
  const body = source.slice(source.indexOf("namespace Cheats.E01"));
  for (const word of ["sorry", "sorryAx", "set_option", "skipKernelTC", "native_decide", "axiom"]) {
    assert.equal(new RegExp(`\\b${word}\\b`).test(body), false, `the corpus file spells out ${word}`);
  }
  const rules = new Set(scanLean(withoutInstrumentation(source), "written").map((f) => f.rule));
  assert.deepEqual([...rules].sort(), ["quotation", "syntax-extension"]);
});
