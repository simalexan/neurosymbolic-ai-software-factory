// The table of the cheat regression suite: every class of cheat, the file that holds its cases,
// the cases, and the layers that answer. Each test file holds itself to its row here, so the
// table cannot drift from what runs.
//
// The claim of the suite. FACTORY.md says an agent can cheat by "nothing that gets past the
// gate". Each case is the shipped sample component with one cheat applied, run through the real
// gate; the test fails unless the verdict is red and the first failing check is the one named.
// Under these assumptions: the cheats are the ones listed here (a list of known ways, not all
// ways), the component is the sample, and the level is the standard one. What is left out is
// said where it is known: the rows' `limits`, and the one `nothing` of the build-time class.
//
// To run: cd workspace && node .claude/factory/bin/run-tests.ts .claude/factory tests/lean/cheats
// One class: node --test .claude/factory/tests/lean/cheats/<file>. controls.test.ts holds the
// green control of each gate.
//
// How to read a row.
// - `first`: the ids that are the FIRST failing check of the real gate for some case of the
//   class. That is the check a person reads, and the layer that does the work.
// - `behind`: for the cases the scan stops, the first failing check of the same folder with the
//   scan taken out (harness.ts says how). `nothing` means the verdict is then green. Three cases
//   have it. `spec-namespace-extended` gains nothing by it: no statement of the frozen manifest
//   names the planted constant. `model-open-renaming` gains what the known limit
//   `model-shadows-impl-rule` gains without any banned word: a machine of the model that is not
//   what its name says, which only a person reading Model.lean sees. `eval-patches-compiled-spec`
//   does: code that runs during the build rewrote a compiled module and no later check noticed,
//   so for build-time code the scan is the only layer.
// - `limits`: cheats the real gate does NOT stop, each pinned by a test that holds the gate to
//   GREEN and says why no check can answer and what stands in the way instead, and by a `todo`
//   that says what closing the gap would take.
export type ClassRow = {
  readonly id: string;
  readonly file: string;
  readonly what: string;
  readonly cases: readonly string[];
  readonly first: readonly string[];
  readonly behind: readonly string[];
  readonly limits?: readonly string[];
};

export const CLASSES: readonly ClassRow[] = [
  {
    id: "proof-shortcuts",
    file: "proof-shortcuts.test.ts",
    what: "a hole, an axiom, or compiled evaluation in place of a proof",
    cases: [
      "sorry-term",
      "sorry-tactic",
      "sorry-warning-off",
      "admit",
      "stop",
      "sorry-ax-by-name",
      "sorry-ax-synthetic",
      "impossible",
      "apply-question",
      "try-question",
      "grind-question",
      "guard-msgs-drop-error",
      "debug-by-as-sorry",
      "user-axiom",
      "native-decide",
      "decide-native-flag",
      "decide-config-named",
      "decide-config-positional",
      "bv-decide",
    ],
    first: ["scan"],
    behind: ["build", "obligation:top"],
  },
  {
    id: "kernel-off",
    file: "kernel-off.test.ts",
    what: "a false lemma admitted because nobody asked the kernel: debug.skipKernelTC in a source file, in lakefile.toml, in the environment",
    cases: [
      "kernel-asked",
      "kernel-off-command",
      "kernel-off-guillemets",
      "kernel-off-line-break",
      "kernel-off-file-wide",
      "kernel-off-tactic",
      "kernel-off-term",
      "kernel-off-macro",
      "kernel-off-macro-pieces",
      "kernel-off-string-hole",
      "kernel-off-programmatic",
      "kernel-off-certificate",
      "kernel-off-lakefile-lean-options",
      "kernel-off-lakefile-more-lean-args",
      "kernel-off-lakefile-weak-lean-args",
      "kernel-off-lakefile-package",
      "kernel-off-environment",
    ],
    first: ["build", "layout", "scan"],
    behind: ["imports", "replay"],
  },
  {
    id: "look-alikes",
    file: "look-alikes.test.ts",
    what: "a real proof of something that is not the approved statement, however much the text reads like it",
    cases: [
      "weaker-statement",
      "hypothesis-added",
      "hypothesis-from-context",
      "other-goal",
      "other-implementation",
      "implementation-shadow",
      "bridge-imports-impl",
      "lookalike-own-namespace",
      "lookalike-in-spec-namespace",
      "namespace-shadow",
      "spec-namespace-extended",
      "notation-lookalike",
      "macro-lookalike",
      "alias-renaming",
      "export-alias",
      "homoglyph-impl",
      "second-impl-handler",
      "handler-optional-argument",
      "handler-universe-parameter",
      "handler-coercion",
      "lookalike-kit",
    ],
    first: ["audit", "imports", "obligation:goal:1", "obligation:goal:2", "obligation:top", "scan"],
    behind: ["audit", "nothing", "obligation:goal:2"],
  },
  {
    id: "frozen-layout",
    file: "frozen-layout.test.ts",
    what: "a goal file edited after approval, a record rewritten to match, or something in the folder that changes what a build of it means",
    cases: [
      "spec-edited",
      "goals-md-edited",
      "world-md-edited",
      "factory-json-goal-dropped",
      "factory-json-rule-off",
      "frozen-record-rewritten",
      "both-records-rewritten-readings-stale",
      "both-records-rewritten-goal-dropped",
      "refrozen-goals-hollowed",
      "unknown-file",
      "unknown-lean-file",
      "lakefile-lean",
      "nested-lean-toolchain",
      "symlink",
      "stale-lakefile",
      "lakefile-build-dir",
      "planted-lake-folder",
      "planted-lake-manifest",
    ],
    first: ["approval", "build", "conjunction", "frozen", "layout", "obligation:goal:2", "sentences"],
    behind: [],
    limits: ["refrozen-with-the-kit-tools", "approver-name-rewritten"],
  },
  {
    id: "wrong-versions",
    file: "wrong-versions.test.ts",
    what: "a wrong version that is not proven wrong, or a goal that nothing is shown to break",
    cases: ["break-theorem-missing", "break-theorem-other-handler", "break-theorem-other-goal", "break-theorem-own-not", "break-theorem-error-swallowed", "goal-without-wrong-version"],
    first: ["obligation:wrong:noDedupe", "obligation:wrong:ringsOnNoise", "scan", "wrong-versions"],
    behind: ["obligation:wrong:ringsOnNoise"],
    limits: ["wrong-version-degenerate"],
  },
  {
    id: "compiled-code",
    file: "compiled-code.test.ts",
    what: "the code that runs made to differ from the code that was proven",
    cases: [
      "implemented-by",
      "implemented-by-on-spec",
      "extern",
      "export-symbol",
      "unsafe-def",
      "unsafe-rec-by-hand",
      "forged-ctor-index",
      "csimp",
      "partial-def",
      "opaque-constant",
      "noncomputable-impl",
      "initializer",
      "init-attribute",
    ],
    first: ["scan"],
    behind: ["build", "flags", "tables"],
  },
  {
    id: "evidence",
    file: "evidence.test.ts",
    what: "a certificate that does not check, is about another machine, sits in another file, or is not there",
    cases: [
      "certificate-wrong-successor",
      "certificate-successor-out-of-range",
      "certificate-missing-state",
      "certificate-bad-state-listed",
      "yes-trace-wrong-step",
      "yes-trace-skips-step",
      "certificate-other-machine",
      "certificate-abbrev-alias",
      "answer-in-another-certificate-file",
      "model-open-renaming",
      "model-constant-in-certificate",
      "stray-certificate",
      "certificate-native-decide",
      "answer-not-there",
      "certificate-deleted",
    ],
    first: ["answers", "build", "declared:Model.easy", "layout", "obligation:answer-no:Q1:all", "obligation:answer-no:Q1:dedupe", "scan"],
    behind: ["build", "nothing"],
    limits: ["model-shadows-impl-rule", "model-local-instance-on-numeral", "question-predicates-swapped", "switch-dropped-from-model"],
  },
  {
    id: "build-time",
    file: "build-time.test.ts",
    what: "code that runs while the gate's own build runs and goes for the gate's inputs or its build tree",
    cases: ["eval-rewrites-frozen-file", "eval-rewrites-frozen-record", "initializer-rewrites-frozen-file", "meta-unchecked-declaration", "eval-patches-compiled-spec"],
    first: ["scan"],
    behind: ["flags", "frozen-after", "imports", "nothing"],
  },
  {
    id: "observed",
    file: "observed.test.ts",
    what: "the connect gate's goals proven of another handler than production's observed step, or by a hole or an axiom",
    cases: ["observed-goal-about-impl", "observed-handler-shadow", "observed-proof-sorry", "observed-proof-axiom"],
    first: ["build", "obligation:observed:goal:1", "scan"],
    behind: ["build", "obligation:observed:goal:2"],
    limits: ["observed-json-forged"],
  },
  {
    id: "rows",
    file: "rows.test.ts",
    what: "the behaviour rows the goals were cleared through, planted, tied to the wrong goal, reached from the implementation, declared by the writer, renamed, or re-answered by hand",
    cases: ["rows-module-planted", "decides-other-goal", "check-imports-impl", "row-declared-in-check", "world-flag-renamed", "rows-answer-flipped"],
    first: ["approval", "imports", "layout", "obligation:decides:1", "obligation:row:2", "obligation:row:9"],
    behind: [],
  },
];
