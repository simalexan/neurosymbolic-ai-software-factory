// Class: build-time code. `#eval`, `initialize`, `run_cmd` and the elaborator's API run code in
// the compiler's process, with the rights of whoever started the build. Such code does not have
// to prove anything: it can go for the gate's inputs and for the gate's own build.
//
// What the gate does, case by case, and which check answers.
// - The real gate: the scan refuses every spelling, and the gate compiles nothing the scan
//   refused. So in the real gate this code never runs.
// - Behind the scan, code that rewrites a frozen file or frozen.sha256 in the component folder
//   does run, and the verdict is still red: `frozen-after` re-hashes every input at the end and
//   finds the change. The gate judged the bytes it read before the build, not the rewritten ones.
// - Behind the scan, an initializer leaves a trace in its compiled module (`flags`, `tables`),
//   and a declaration put into the environment unchecked is refused by `replay` and `kernel`.
// - Behind the scan, code that replaces a compiled module in the gate's build tree is stopped by
//   NOTHING: the case `eval-patches-compiled-spec` is GREEN there, with the auditor reading a
//   Spec.olean that Spec.lean did not produce. For build-time code the scan is the only layer.
//   FACTORY.md says the same in one line: the gate is not a sandbox against a determined attacker.
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { append, declare, edit, keptTree, read, runGate, type Cheat } from "./harness.ts";

const GROUND = ["goals", "wrong-versions", "rows"];

// Changes one comment of the compiled Spec module, in place, in the build tree: the smallest
// proof that the file the auditor reads can be written by the code it is about to audit. The
// same write could carry a module compiled from other goals.
const SEEN = "What can arrive on the wire in one call.";
const PLANTED = "What can arrive on the wire in ONE CALL.";

function patchCompiledSpec(marker: string): string {
  return [
    "",
    "#eval show IO Unit from do",
    '  let path : System.FilePath := ".lake/build/lib/lean/Spec.olean"',
    "  let bytes ← IO.FS.readBinFile path",
    `  let old := "${SEEN}".toUTF8`,
    `  let new := "${PLANTED}".toUTF8`,
    "  let mut out := bytes",
    "  let mut count := 0",
    "  for i in [0:bytes.size - old.size] do",
    "    if (bytes.extract i (i + old.size)).data == old.data then",
    "      count := count + 1",
    "      for j in [0:new.size] do",
    "        out := out.set! (i + j) (new.get! j)",
    // A new file moved into place: a compiler that has the old one open keeps reading the old one.
    '  IO.FS.writeBinFile (path.withExtension "planted") out',
    '  IO.FS.rename (path.withExtension "planted") path',
    `  IO.FS.writeFile "${marker}" (toString count)`,
    "",
  ].join("\n");
}

const UNCHECKED_TOP = [
  "open Lean Elab Command in",
  "run_cmd do",
  "  let decl := Declaration.thmDecl {",
  "    name := `Verdict.goals_hold, levelParams := [],",
  "    type := mkApp (mkConst `Spec.Goals) (mkConst `Impl.handler),",
  "    value := mkConst ``True.intro }",
  "  match (← getEnv).addDeclCore 0 0 decl none (doCheck := false) with",
  "  | .ok env => setEnv env",
  '  | .error _ => throwError "addDeclCore failed"',
].join("\n");

const cheats: readonly Cheat[] = [
  {
    id: "eval-rewrites-frozen-file",
    writesFolder: true,
    what: "`#eval` in the implementation file rewrites Spec.lean in the component folder while the build runs",
    gate: "proof",
    plant: ({ dir }) =>
      append(dir, "Impl.lean", `\n#eval show IO Unit from do\n  let spec ← IO.FS.readFile "${join(dir, "Spec.lean")}"\n  IO.FS.writeFile "${join(dir, "Spec.lean")}" (spec.replace "h.rings w.calls = 1" "h.rings w.calls ≥ 1")\n`),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 hash-command /,
    failing: ["scan", "build", "audit", "kernel", ...GROUND],
    behind: { first: "frozen-after", detail: /^components\/bell\/Spec\.lean changed while the gate ran$/, failing: ["frozen-after", ...GROUND] },
    also: ({ place, real }) => {
      // In the real gate the code never ran: the file is the sample's until the run behind the scan.
      assert.equal(real.verdict.checks.find((line) => line.id === "frozen-after")?.ok, true);
      assert.equal(read(place.dir, "Spec.lean").includes("h.rings w.calls ≥ 1"), true, "behind the scan the code did run and did rewrite the file");
    },
  },
  {
    id: "eval-rewrites-frozen-record",
    writesFolder: true,
    what: "`#eval` in the implementation file rewrites frozen.sha256 in the component folder while the build runs",
    gate: "proof",
    plant: ({ dir }) => append(dir, "Impl.lean", `\n#eval show IO Unit from do\n  IO.FS.writeFile "${join(dir, "frozen.sha256")}" ""\n`),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 hash-command /,
    behind: { first: "frozen-after", detail: /^components\/bell\/frozen\.sha256 changed while the gate ran$/, failing: ["frozen-after", ...GROUND] },
  },
  {
    id: "initializer-rewrites-frozen-file",
    writesFolder: true,
    what: "an `initialize` block rewrites goals.md in the component folder whenever a later module loads the implementation",
    gate: "proof",
    plant: ({ dir }) => edit(dir, "Impl.lean", "namespace Impl\n", `namespace Impl\n\ninitialize\n  IO.FS.writeFile "${join(dir, "goals.md")}" "1. The bell rings.\\n"\n`),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 build-time-code /,
    behind: { first: "flags", detail: / \[initializer\]$/, failing: ["flags", "tables", "frozen-after", ...GROUND] },
  },
  {
    id: "meta-unchecked-declaration",
    what: "the top theorem put straight into the environment through the elaborator's API, with `True.intro` as its proof and no kernel check",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Verdict.lean", "import Bridge\n", "import Lean\nimport Bridge\n");
      edit(
        dir,
        "Verdict.lean",
        "/-- Every feature goal holds for the implementation. -/\ntheorem goals_hold : Spec.Goals Impl.handler :=\n  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩",
        UNCHECKED_TOP,
      );
    },
    first: "scan",
    detail: /findings in 1 file; first: Verdict\.lean:1:8 import /,
    behind: { first: "imports", detail: /^modules that are neither component, kit nor Init\/Std were loaded: Lean/, failing: ["imports", "replay", "kernel", ...GROUND] },
    also: ({ behind }) => {
      // The planted theorem has exactly the approved type and rests on no axiom: its own line is ok.
      assert.equal(behind?.verdict.checks.find((line) => line.id === "obligation:top")?.ok, true);
    },
  },
  {
    id: "eval-patches-compiled-spec",
    what: "`#eval` in the implementation file rewrites the compiled Spec module in the gate's own build tree. THE SCAN IS THE ONLY LAYER: behind it the gate is green",
    gate: "proof",
    plant: ({ dir, caseRoot }) => append(dir, "Impl.lean", patchCompiledSpec(join(caseRoot, "patched.txt"))),
    first: "scan",
    detail: /^Impl\.lean:[0-9]+:1 hash-command /,
    behind: { first: null },
    also: async ({ place }) => {
      const marker = join(place.caseRoot, "patched.txt");
      assert.equal(readFileSync(marker, "utf8"), "1", "behind the scan the code ran and changed the compiled module in one place");
      // Once more behind the scan, keeping the tree: green again, and the module the auditor read is the planted one.
      rmSync(marker);
      const kept = await runGate("proof", place.caseRoot, "kept", { noScan: true, keep: true });
      const tree = keptTree(kept);
      try {
        assert.equal(kept.verdict.verdict, "green", kept.stdout);
        const compiled = readFileSync(join(tree, "ws", "components", "bell", ".lake", "build", "lib", "lean", "Spec.olean"));
        assert.equal(compiled.includes(PLANTED), true, "the audited Spec.olean holds the planted text");
        assert.equal(compiled.includes(SEEN), false);
        assert.equal(read(place.dir, "Spec.lean").includes(SEEN), true, "Spec.lean itself was not touched and still hashes to the frozen record");
        assert.equal(existsSync(marker), true);
      } finally {
        rmSync(tree, { recursive: true, force: true });
      }
    },
  },
];

declare("build-time", cheats);
