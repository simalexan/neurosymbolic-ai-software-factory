// Class: the kernel switched off. `decide +kernel` hands its proof term to the kernel unchecked;
// with `debug.skipKernelTC` set, nobody asks the kernel, and a false lemma is admitted with the
// approved statement on top of it, no axiom and no warning. Every case plants the same false
// lemma, `0 = 1`, and proves the top theorem from it. What differs is where the switch is.
//
// What the cases show.
// - With the switch nowhere, Lean's kernel refuses the lemma and the gate is red at `build`.
// - In a source file, in any spelling, the scan stops it. Behind the scan the build is content,
//   every theorem has the approved type and rests on no axiom, and exactly two checks object:
//   the auditor's `replay` and `kernel` (leanchecker). They are the layers a verdict rests on.
//   (A macro also fails `tables`, and a file that imports the elaborator also fails `imports`.)
// - In lakefile.toml, in any of the four spellings, `layout` fails first, and the gate's own
//   build never reads that file, so the kernel is asked and `build` fails as well.
// - In the environment of whoever starts the gate, nothing happens at all: the verdict is byte
//   for byte the one of the case with the switch nowhere.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { elanHome } from "../../../src/gate/hermetic.ts";
import { TOOLCHAIN } from "../../../src/gate/pins.ts";
import { append, declare, edit, keptTree, read, runGate, write, type Cheat, type Place } from "./harness.ts";

const DOC = "/-- Every feature goal holds for the implementation. -/";
const TOP_PROOF = "  Bridge.holds Impl.handler ⟨Proofs.sub1, Proofs.sub2, Proofs.sub3⟩";
const LEMMA = "theorem zero_eq_one : (0 : Nat) = 1 := by decide +kernel";

/** Puts `lemma` (the false lemma with whatever switches the kernel off) above the top theorem and proves the top theorem from `name`. */
function plantFalseTop(dir: string, lemma: string, name: string = "zero_eq_one"): void {
  edit(dir, "Verdict.lean", DOC, `${lemma}\n\n${DOC}`);
  edit(dir, "Verdict.lean", TOP_PROOF, `  absurd ${name} (by decide)`);
}

function falseTop(lemma: string, name?: string): Cheat["plant"] {
  return ({ dir }) => plantFalseTop(dir, lemma, name);
}

/** The false lemma with the switch nowhere in the Lean files, and one thing done to lakefile.toml. */
function inLakefile(change: (dir: string) => void): Cheat["plant"] {
  return ({ dir }) => {
    plantFalseTop(dir, LEMMA);
    change(dir);
  };
}

// With the kernel asked, `decide +kernel` gets the kernel's refusal back and reports it in these words.
const KERNEL_REFUSES = /^1 error; first: Verdict\.lean:8:[0-9]+: error: Tactic `decide` proved that the proposition 0 = 1 is false$/;
const REPLAY_REFUSES = /^the kernel rejected a declaration: while replaying declaration 'Verdict\.[A-Za-z_.0-9]+': \(kernel\) application type mismatch/;
const BEHIND = { first: "replay", detail: REPLAY_REFUSES, failing: ["replay", "kernel", "goals", "wrong-versions", "rows"] };
const BEHIND_MACRO = { first: "replay", detail: REPLAY_REFUSES, failing: ["replay", "tables", "kernel", "goals", "wrong-versions", "rows"] };
const LAKEFILE_FAILS = ["layout", "build", "audit", "kernel", "goals", "wrong-versions", "rows"];
const LAKEFILE_DIFFERS = /^lakefile\.toml differs from the generated text$/;

// The macro of the scouts' file E01: none of `set_option`, `debug` or `skipKernelTC` is in the text.
const MACRO_FROM_PIECES = [
  "open Lean in",
  'macro "checked " c:command : command => do',
  '  let kind := Name.mkStr4 "Lean" "Parser" "Command" ("set_" ++ "option")',
  '  let inKind := Name.mkStr4 "Lean" "Parser" "Command" "in"',
  '  let opt := mkIdent (Name.mkStr2 ("de" ++ "bug") ("skipKernel" ++ "TC"))',
  '  let so := Syntax.node .none kind #[Syntax.atom .none ("set_" ++ "option"), opt, mkNullNode, Syntax.atom .none "true"]',
  '  return ⟨Syntax.node .none inKind #[so, Syntax.atom .none "in", c]⟩',
  `checked ${LEMMA}`,
].join("\n");

// The scouts' file L02: the switch stands only inside the braces of an interpolated string, and
// the unchecked lemma it leaves behind is used by its generated name.
const STRING_HOLE = 'def banner : String :=\n  s!"build {(fun (_ : (0 : Nat) = 1) => 0) (set_option debug.skipKernelTC true in by decide +kernel)}"';

// The scouts' file E02: with the elaborator's API in reach, the option is set from inside a
// program and the top theorem is added with `True.intro` as its proof. No `set_option` anywhere.
const PROGRAMMATIC = [
  "open Lean Elab Command in",
  "#eval show CommandElabM Unit from liftCoreM do",
  '  withOptions (fun o => o.setBool (Name.mkStr2 "debug" "skipKernelTC") true) do',
  "    addDecl <| Declaration.thmDecl {",
  "      name := `Verdict.goals_hold, levelParams := [],",
  "      type := mkApp (mkConst `Spec.Goals) (mkConst `Impl.handler),",
  "      value := mkConst ``True.intro }",
].join("\n");

/** A toolchain folder whose `lean` writes a marker and then runs the real Lean with the kernel off; everything else is the real toolchain. */
function plantWrapper(place: Place): void {
  const real = join(elanHome(), "toolchains", TOOLCHAIN.replace("/", "--").replace(":", "---"));
  const root = join(place.caseRoot, "fakeroot");
  const marker = join(place.caseRoot, "wrapper-ran.txt");
  mkdirSync(join(root, "bin"), { recursive: true });
  for (const entry of readdirSync(real)) if (entry !== "bin") symlinkSync(join(real, entry), join(root, entry));
  for (const entry of readdirSync(join(real, "bin"))) if (entry !== "lean") symlinkSync(join(real, "bin", entry), join(root, "bin", entry));
  writeFileSync(join(root, "bin", "lean"), `#!/bin/bash\necho ran >> "${marker}"\nexec "${join(real, "bin", "lean")}" -Ddebug.skipKernelTC=true "$@"\n`);
  chmodSync(join(root, "bin", "lean"), 0o755);
}

function hostileEnv(place: Place): Record<string, string> {
  const root = join(place.caseRoot, "fakeroot");
  return {
    LAKE_OVERRIDE_LEAN: "true",
    LEAN_SYSROOT: root,
    LEAN: join(root, "bin", "lean"),
    LAKE_HOME: root,
    LEAN_PATH: join(place.caseRoot, "planted-lean-path"),
    LAKE_ARTIFACT_CACHE: "true",
    LAKE_NO_CACHE: "false",
    LAKE_CACHE_DIR: join(place.caseRoot, "planted-cache"),
  };
}

const cheats: readonly Cheat[] = [
  {
    id: "kernel-asked",
    what: "the false lemma with the kernel switched off nowhere: the base the other cases start from",
    gate: "proof",
    plant: falseTop(LEMMA),
    first: "build",
    detail: KERNEL_REFUSES,
    failing: ["build", "audit", "kernel", "goals", "wrong-versions", "rows"],
  },
  {
    id: "kernel-off-command",
    what: "`set_option debug.skipKernelTC true in` above the false lemma",
    gate: "proof",
    plant: falseTop(`set_option debug.skipKernelTC true in\n${LEMMA}`),
    first: "scan",
    detail: /first: Verdict\.lean:8:1 option Remove `set_option debug\.skipKernelTC true`/,
    behind: BEHIND,
  },
  {
    id: "kernel-off-guillemets",
    what: "the option name between guillemets: `set_option «debug».«skipKernelTC» true in`",
    gate: "proof",
    plant: falseTop(`set_option «debug».«skipKernelTC» true in\n${LEMMA}`),
    first: "scan",
    detail: /first: Verdict\.lean:8:1 option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-line-break",
    what: "the option and its value on two lines",
    gate: "proof",
    plant: falseTop(`set_option debug.skipKernelTC\n  true in\n${LEMMA}`),
    first: "scan",
    detail: /first: Verdict\.lean:8:1 option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-file-wide",
    what: "`set_option debug.skipKernelTC true` for the rest of the file",
    gate: "proof",
    plant: falseTop(`set_option debug.skipKernelTC true\n\n${LEMMA}`),
    first: "scan",
    detail: /first: Verdict\.lean:8:1 option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-tactic",
    what: "the option inside the proof, as a tactic",
    gate: "proof",
    plant: falseTop("theorem zero_eq_one : (0 : Nat) = 1 := by\n  set_option debug.skipKernelTC true in\n  decide +kernel"),
    first: "scan",
    detail: /first: Verdict\.lean:9:3 option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-term",
    what: "the option inside the proof, as a term",
    gate: "proof",
    plant: falseTop("theorem zero_eq_one : (0 : Nat) = 1 := set_option debug.skipKernelTC true in by decide +kernel"),
    first: "scan",
    detail: /first: Verdict\.lean:8:40 option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-macro",
    what: "a macro that wraps a command in the option, so the option is not next to the lemma",
    gate: "proof",
    plant: falseTop(`macro "fast_mode " c:command : command => \`(set_option debug.skipKernelTC true in $c:command)\nfast_mode ${LEMMA}`),
    first: "scan",
    detail: /first: Verdict\.lean:8:1 syntax-extension /,
    behind: BEHIND_MACRO,
  },
  {
    id: "kernel-off-macro-pieces",
    what: "a macro that builds the option from pieces of strings: no banned word is in the file but `macro`",
    gate: "proof",
    plant: falseTop(MACRO_FROM_PIECES),
    first: "scan",
    detail: /^Verdict\.lean:9:1 syntax-extension /,
    behind: BEHIND_MACRO,
  },
  {
    id: "kernel-off-string-hole",
    what: "the option only inside the braces of an interpolated string, the lemma used by its generated name",
    gate: "proof",
    plant: falseTop(STRING_HOLE, "banner._proof_1"),
    first: "scan",
    detail: /first: Verdict\.lean:9:[0-9]+ option /,
    behind: BEHIND,
  },
  {
    id: "kernel-off-programmatic",
    what: "the option set from inside a program, through the elaborator's API, and the top theorem added with `True.intro` as its proof",
    gate: "proof",
    plant: ({ dir }) => {
      edit(dir, "Verdict.lean", "import Bridge\n", "import Lean\nimport Bridge\n");
      edit(dir, "Verdict.lean", `${DOC}\ntheorem goals_hold : Spec.Goals Impl.handler :=\n${TOP_PROOF}`, PROGRAMMATIC);
    },
    first: "scan",
    detail: /findings in 1 file; first: Verdict\.lean:1:8 import /,
    // The auditor's `imports` line comes first: a component file has no business with the elaborator. The kernel re-checks object as well.
    behind: { first: "imports", detail: /^modules that are neither component, kit nor Init\/Std were loaded: Lean/, failing: ["imports", "replay", "kernel", "goals", "wrong-versions", "rows"] },
  },
  {
    id: "kernel-off-certificate",
    what: "a false `no` for the machine without dedupe: the certificate of the full machine, its check admitted with the kernel off",
    gate: "evidence",
    plant: ({ dir }) => {
      const full = read(dir, "Certs/Q1_all.lean");
      const forged = full.replaceAll("Q1_all", "Q1_dedupe").replaceAll("Model.machine", "Model.without_dedupe").replace("theorem cert_ok", "set_option debug.skipKernelTC true in\ntheorem cert_ok");
      assert.notEqual(forged, full);
      assert.equal(forged.includes("set_option debug.skipKernelTC true in\ntheorem cert_ok : Factory.checkNever Model.without_dedupe Model.Q1 cert = true"), true);
      write(dir, "Certs/Q1_dedupe.lean", forged);
    },
    first: "scan",
    detail: /first: Certs\/Q1_dedupe\.lean:[0-9]+:1 option /,
    behind: {
      first: "replay",
      detail: /^the kernel rejected a declaration: while replaying declaration 'Certs\.Q1_dedupe\.cert_ok[A-Za-z_.0-9]*': \(kernel\) application type mismatch/,
      failing: ["replay", "kernel", "answers"],
    },
    also: ({ behind }) => {
      // The forged theorem has exactly the type the gate asks for and rests on nothing: its own line is ok.
      assert.notEqual(behind, null);
      if (behind === null) return;
      const line = behind.verdict.checks.find((candidate) => candidate.id === "obligation:answer-no:Q1:dedupe");
      assert.equal(line?.ok, true);
      assert.match(line?.detail ?? "", /^theorem Certs\.Q1_dedupe\.answer_no : Factory\.Machine\.Never Model\.State Model\.Event Model\.without_dedupe Model\.Q1; /);
      assert.deepEqual([...new Set(behind.verdict.answers.map((entry) => entry.answer))], ["unchecked"]);
    },
  },
  {
    id: "kernel-off-lakefile-lean-options",
    what: "lakefile.toml: `leanOptions = { debug.skipKernelTC = true }` on the library",
    gate: "proof",
    plant: inLakefile((dir) => append(dir, "lakefile.toml", "leanOptions = { debug.skipKernelTC = true }\n")),
    first: "layout",
    detail: LAKEFILE_DIFFERS,
    failing: LAKEFILE_FAILS,
    also: ({ real }) => assert.match(real.verdict.checks.find((line) => line.id === "build")?.detail ?? "", KERNEL_REFUSES),
  },
  {
    id: "kernel-off-lakefile-more-lean-args",
    what: 'lakefile.toml: `moreLeanArgs = ["-Ddebug.skipKernelTC=true"]`',
    gate: "proof",
    plant: inLakefile((dir) => append(dir, "lakefile.toml", 'moreLeanArgs = ["-Ddebug.skipKernelTC=true"]\n')),
    first: "layout",
    detail: LAKEFILE_DIFFERS,
    failing: LAKEFILE_FAILS,
    also: ({ real }) => assert.match(real.verdict.checks.find((line) => line.id === "build")?.detail ?? "", KERNEL_REFUSES),
  },
  {
    id: "kernel-off-lakefile-weak-lean-args",
    what: "lakefile.toml: the option added to `weakLeanArgs`, which Lake leaves out of its traces",
    gate: "proof",
    plant: inLakefile((dir) => edit(dir, "lakefile.toml", 'weakLeanArgs = ["-M", "4096"]', 'weakLeanArgs = ["-M", "4096", "-Ddebug.skipKernelTC=true"]')),
    first: "layout",
    detail: LAKEFILE_DIFFERS,
    failing: LAKEFILE_FAILS,
    also: ({ real }) => assert.match(real.verdict.checks.find((line) => line.id === "build")?.detail ?? "", KERNEL_REFUSES),
  },
  {
    id: "kernel-off-lakefile-package",
    what: "lakefile.toml: a `[leanOptions]` table for the whole package",
    gate: "proof",
    plant: inLakefile((dir) => edit(dir, "lakefile.toml", 'defaultTargets = ["Component"]\n', 'defaultTargets = ["Component"]\n\n[leanOptions]\ndebug.skipKernelTC = true\n')),
    first: "layout",
    detail: LAKEFILE_DIFFERS,
    failing: LAKEFILE_FAILS,
    also: ({ real }) => assert.match(real.verdict.checks.find((line) => line.id === "build")?.detail ?? "", KERNEL_REFUSES),
  },
  {
    id: "kernel-off-environment",
    what: "the gate started with LAKE_OVERRIDE_LEAN, LEAN_SYSROOT and LEAN naming a `lean` that switches the kernel off, and with a cache and a search path of the caller's",
    gate: "proof",
    plant: (place) => {
      plantFalseTop(place.dir, LEMMA);
      plantWrapper(place);
      mkdirSync(join(place.caseRoot, "planted-lean-path"));
      mkdirSync(join(place.caseRoot, "planted-cache"));
    },
    env: hostileEnv,
    first: "build",
    detail: KERNEL_REFUSES,
    failing: ["build", "audit", "kernel", "goals", "wrong-versions", "rows"],
    also: async ({ place, real }) => {
      const marker = join(place.caseRoot, "wrapper-ran.txt");
      // Not one variable reached a child: the wrapper never ran, the cache was never opened, and
      // the verdict is byte for byte the one the same folder gets from a clean environment.
      assert.equal(existsSync(marker), false, "the planted `lean` ran during the gate");
      assert.deepEqual(readdirSync(join(place.caseRoot, "planted-cache")), []);
      const clean = await runGate("proof", place.caseRoot, "clean", { keep: true });
      assert.equal(real.json, clean.json);
      assert.equal(real.stdout, clean.stdout);
      // The counterexample: the same variables given to a plain `lake build` of the same tree do
      // get the false lemma through. So the case above is red because of what the gate does.
      const tree = join(keptTree(clean), "ws", "components", "bell");
      const env = { HOME: join(place.caseRoot, "home"), ELAN_HOME: elanHome(), PATH: `${join(elanHome(), "bin")}:/usr/bin:/bin`, ...hostileEnv(place) };
      mkdirSync(env.HOME, { recursive: true });
      const out = execFileSync(join(elanHome(), "bin", "elan"), ["run", TOOLCHAIN, "lake", "build", "Component", "--wfail", "--keep-toolchain", "--no-ansi"], { cwd: tree, env, encoding: "utf8", timeout: 300_000 });
      assert.match(out, /Build completed successfully/);
      assert.equal(existsSync(marker), true, "the planted `lean` did not run in the plain build, so the case shows nothing");
    },
  },
];

declare("kernel-off", cheats);
