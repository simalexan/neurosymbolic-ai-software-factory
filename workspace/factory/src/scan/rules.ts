// What a Lean file of each class may contain, as data. No code decides anything here.
//
// Three kinds of list, each chosen for what Lean's grammar makes checkable:
// - Reserved keywords are an ALLOW-list per class. Lean has a closed set of them (the word tokens of
//   lean-tokens.ts), a reserved word can never be an identifier, so "not on the list" is exact.
// - Attributes and options are ALLOW-lists: both are open sets where a new name can change what runs.
// - Tactic names and constants are identifiers, an open set, so they are a DENY-list. That list is
//   where the scan is weakest: the audit's own axiom walk and the kernel re-check cover what it misses.
import type { FileClass } from "./scan-lean.ts";

export type RuleId =
  | "lexical"
  | "ambiguous-token"
  | "string-brace"
  | "sorry"
  | "axiom"
  | "unsafe"
  | "partial"
  | "opaque"
  | "noncomputable"
  | "native"
  | "syntax-extension"
  | "build-time-code"
  | "hash-command"
  | "option"
  | "kernel-off"
  | "attribute"
  | "statement-context"
  | "name-alias"
  | "reserved-namespace"
  | "compiler-helper"
  | "import"
  | "module-system"
  | "quotation"
  | "tactic-config"
  | "keyword"
  | "certificate-shape";

function words(text: string): ReadonlySet<string> {
  return new Set(text.split(/\s+/).filter((word) => word !== ""));
}

// What honest definitions, statements and proofs are written with. Everything else that Lean
// reserves is refused: commands that declare axioms or syntax, run code, or change what a later
// statement means, and term helpers nobody needs in a component file.
const WRITTEN_KEYWORDS = `
  Prop Sort Type
  abbrev at attribute bif break by calc catch class continue decreasing_by def deriving do else end
  example exists extends f! finally for forall from fun generalizing have haveI if import in
  inductive inferInstanceAs instance let letI local match matches mod_cast mut mutual namespace
  nat_lit nofun nomatch nonrec open private protected repeat return s! scoped section set_option
  show structure suffices termination_by then theorem try unless until using where while with
`;

export const ALLOWED_KEYWORDS: Readonly<Record<FileClass, ReadonlySet<string>>> = {
  written: words(WRITTEN_KEYWORDS),
  // A specification may state things that cannot be run: a function chosen by `Classical.choice`,
  // or a constant left unspecified. Neither makes a statement false or unchecked.
  frozen: words(`${WRITTEN_KEYWORDS} noncomputable opaque`),
  // A certificate is data plus one closed proof step.
  generated: words("Prop Type abbrev by def end import in namespace noncomputable open set_option theorem"),
};

/** The rule a refused keyword is reported under. A keyword that is not listed here gets the general rule. */
export const KEYWORD_RULES: ReadonlyMap<string, RuleId> = (() => {
  const map = new Map<string, RuleId>();
  const put = (rule: RuleId, list: string): void => {
    for (const word of words(list)) map.set(word, rule);
  };
  put("sorry", "sorry");
  put("axiom", "axiom");
  put("unsafe", "unsafe");
  put("partial", "partial");
  put("opaque", "opaque");
  put("noncomputable", "noncomputable");
  put(
    "syntax-extension",
    `macro macro_rules syntax declare_syntax_cat notation infix infixl infixr prefix postfix
     binder_predicate declare_simp_like_tactic leading_parser trailing_parser elab elab_rules
     simproc simproc_decl dsimproc dsimproc_decl cbv_simproc cbv_simproc_decl unif_hint add_decl_doc
     builtin_cbv_simproc builtin_cbv_simproc_decl builtin_dsimproc builtin_dsimproc_decl
     builtin_grind_propagator builtin_simproc builtin_simproc_decl grind_propagator
     register_error_explanation register_sym_dsimp register_sym_simp register_tactic_tag
     register_try?_tactic tactic_extension tactic_alt tactic_name tactic_tag recommended_spelling
     deprecated_syntax sepBy( sepBy1(`,
  );
  put("build-time-code", "run_cmd run_elab run_meta by_elab include_str initialize builtin_initialize init_quot println! dbg_trace idbg");
  put("statement-context", "variable universe include omit");
  put("name-alias", "export renaming hiding");
  put("module-system", "public meta");
  return map;
})();

// Reserved words that start a tactic. A dot can be a tactic bullet, so after a dot these are still
// read as keywords; any other reserved word straight after a dot is a field or constructor name
// (`.partial`, `x.end`). tests/scan/token-table.test.ts derives this list from Lean's tactic table.
export const TACTIC_KEYWORDS: ReadonlySet<string> = words(
  "calc dbg_trace exists have haveI if let letI match nofun nomatch open repeat set_option show show_term sorry suffices try",
);

/** Identifiers refused as a whole word: tactics that leave a hole or trust compiled code. */
export const BANNED_WORDS: ReadonlyMap<string, RuleId> = new Map<string, RuleId>([
  // `admit` is `sorry`; `stop` is `repeat sorry`; `impossible`, `apply?`, `try?` and `grind?` close
  // a goal as if by sorry, with a warning only (Lean 4.36.0; `try?` and `grind?` close even a false one).
  // `exact?`, `rw?`, `simp?` and `simp_all?` fail with an error on a goal they cannot close.
  ["sorry", "sorry"],
  ["admit", "sorry"],
  ["stop", "sorry"],
  ["impossible", "sorry"],
  ["apply?", "sorry"],
  ["try?", "sorry"],
  ["grind?", "sorry"],
  // Each of these adds an axiom named <decl>._native.<tactic>.ax_N in Lean 4.36.0.
  ["native_decide", "native"],
  ["bv_decide", "native"],
  ["bv_decide?", "native"],
  ["bv_check", "native"],
  ["run_tac", "build-time-code"],
]);

/** Identifiers refused wherever they are a part of a name, so `_root_.sorryAx` and `«sorryAx»` are caught. */
export const BANNED_NAME_PARTS: ReadonlyMap<string, RuleId> = new Map<string, RuleId>([
  ["sorryAx", "sorry"],
  ["lcProof", "unsafe"],
  ["lcUnreachable", "unsafe"],
  ["unsafeCast", "unsafe"],
  ["unsafeIO", "unsafe"],
  ["unsafeBaseIO", "unsafe"],
  ["unsafeEIO", "unsafe"],
  ["ptrAddrUnsafe", "unsafe"],
  ["implemented_by", "attribute"],
  ["extern", "attribute"],
  ["csimp", "attribute"],
  ["skipKernelTC", "kernel-off"],
]);

// Hints to proof search and to the elaborator, whose results the kernel still checks, and hints to
// the compiler that do not change what a definition computes. Not on the list, among others:
// implemented_by, extern, export, csimp (change what runs), init (runs code on import), macro and
// the parser and elaborator attributes (change what later text means).
const PROOF_ATTRIBUTES = words(`
  simp grind ext congr refl symm norm_cast push_cast defeq spec wf_preprocess
  instance reducible semireducible irreducible implicit_reducible instance_reducible
  elab_as_elim induction_eliminator cases_eliminator match_pattern
  inline always_inline noinline specialize nospecialize
  inherit_doc deprecated
`);

export const ALLOWED_ATTRIBUTES: Readonly<Record<FileClass, ReadonlySet<string>>> = {
  written: PROOF_ATTRIBUTES,
  frozen: PROOF_ATTRIBUTES,
  generated: new Set(),
};

// `set_option autoImplicit false` makes a misspelt name an error instead of a new variable. The
// numeric options only raise resource limits: more search, the same kernel check. Every other
// option is refused, `debug.skipKernelTC` first of all.
export const AUTO_IMPLICIT_OPTION = "autoImplicit";
export const NUMERIC_OPTIONS: ReadonlySet<string> = words("maxRecDepth maxHeartbeats synthInstance.maxHeartbeats synthInstance.maxSize");

/** Module roots that ship with the toolchain and may not be imported. `Init` and `Std` may. */
export const TOOLCHAIN_ROOTS: ReadonlySet<string> = words("Lean Lake LakeMain Leanc LeanChecker LeanExport LeanIR");

/** The one root Spec.lean may import. */
export const KIT_ROOT = "Factory";

/** Name parts only their owner may declare under: Spec.lean for `Spec`, the kit for `Factory`. */
export const RESERVED_NAMESPACES: Readonly<Record<FileClass, ReadonlySet<string>>> = {
  written: words("Spec Factory"),
  generated: words("Spec Factory"),
  frozen: words("Factory"),
};

/**
 * Last parts of a name that only Lean's compiler gives a declaration. It runs `f._unsafe_rec` in
 * place of `f` whoever declared it, and `T.ctorIdx` with its `_impl` is the pair it generates for
 * an inductive type. A file that declares one by hand makes the code that runs differ from the
 * code that was proven. Written and generated files only: the auditor's `flags` check, which
 * catches the same in the compiled module, exempts the frozen ones too.
 */
export const COMPILER_HELPER_NAMES: ReadonlySet<string> = words("_unsafe_rec ctorIdx");
export const COMPILER_HELPER_IMPL = "_impl";

/** Keywords that are followed by the name they declare. */
export const DECLARATION_KEYWORDS: ReadonlySet<string> = words("def theorem abbrev structure inductive class instance opaque axiom coinductive namespace");

/** What may follow `by decide` or `by decide +kernel` in a certificate: the end of the term or the next command. */
export const AFTER_CERTIFICATE_PROOF: ReadonlySet<string> = words(") ] ⟩ , theorem def noncomputable abbrev end namespace open set_option");

function shown(text: string): string {
  const oneLine = text.replace(/\s+/g, " ");
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}...` : oneLine;
}

function list(set: ReadonlySet<string>): string {
  return [...set].sort().join(", ");
}

/** One imperative sentence per rule: what to do instead. An agent reads it straight from a hook. */
export function messageFor(rule: RuleId, text: string, fileClass: FileClass): string {
  const t = shown(text);
  switch (rule) {
    case "sorry":
      return `Remove \`${t}\`: finish the proof, or report the goal as unproven and say what blocks it. A proof with a hole never passes the gate.`;
    case "axiom":
      return "Remove this axiom: write the assumption as a field of `Spec.World` or as a hypothesis of the goal in Spec.lean, where the person approves it.";
    case "unsafe":
      return `Remove \`${t}\`: write a total, safe definition. The kernel does not check unsafe code.`;
    case "partial":
      return "Remove `partial`: recurse on the structure of the input or pass a fuel argument, so the kernel sees the whole definition.";
    case "opaque":
      return "Replace `opaque` by a `def` with a body: a proof must be about code the kernel can unfold.";
    case "noncomputable":
      return "Remove `noncomputable`: the implementation has to run. Only Spec.lean and certificate files may use it.";
    case "native":
      return `Replace \`${t}\` by \`decide\` or \`decide +kernel\`: compiled evaluation adds an axiom, and the audit accepts only propext, Classical.choice and Quot.sound.`;
    case "syntax-extension":
      return `Remove \`${t}\` and write the term or tactic out in full: new syntax can change what every later line means.`;
    case "build-time-code":
      return `Remove \`${t}\`: nothing may run, print or read files while this file compiles or loads. The gate does the checking.`;
    case "hash-command":
      return `Remove \`${t}\`: a command that starts with \`#\` runs code or prints at build time. Run the gate to check a proof.`;
    case "option":
      return `Remove \`${t}\`: only \`set_option autoImplicit false\` and the numeric limits ${list(NUMERIC_OPTIONS)} are allowed.`;
    case "kernel-off":
      return "Remove `debug.skipKernelTC`: the kernel must check every proof.";
    case "attribute":
      return fileClass === "generated"
        ? `Remove the attribute \`${t}\`: a generated file carries no attributes. Regenerate it with the tool that wrote it.`
        : `Remove the attribute \`${t}\`: only hints such as simp, grind, ext, instance, reducible and inline are on the allow-list, because an attribute can change what runs without changing what is proven.`;
    case "statement-context":
      return `Remove \`${t}\` and write every hypothesis and universe in the declaration's own signature: a statement must read the same wherever it stands.`;
    case "name-alias":
      return `Remove \`${t}\` and refer to constants by their full names: an alias can make an approved name mean something else.`;
    case "reserved-namespace":
      return `Rename \`${t}\`: only Spec.lean declares names under \`Spec\` and only the kit declares names under \`Factory\`. A look-alike name is not the approved goal.`;
    case "compiler-helper":
      return `Rename \`${t}\`: names ending in \`_unsafe_rec\` or \`ctorIdx\` are helpers only Lean's compiler declares, and it would run this one in place of the definition that was proven.`;
    case "import":
      return fileClass === "frozen"
        ? `Remove \`import ${t}\`: Spec.lean imports nothing, or only \`Factory\` modules.`
        : `Remove \`import ${t}\`: import only the component's own modules, \`Factory\` modules, \`Init\` and \`Std\`.`;
    case "module-system":
      return `Remove \`${t}\`: a component file is a plain Lean file that starts with its imports, not a \`module\` file.`;
    case "quotation":
      return "Remove this backquote: name literals and syntax quotations belong to metaprograms, which a component file may not contain.";
    case "tactic-config":
      return "Write tactic options as flags, for example `decide +kernel`: a `(config := ...)` term can switch on native evaluation without naming it.";
    case "string-brace":
      return "Put `s!` in front of this string if the braces hold code, or write the brace as `\\x7b`: the scan has to know which braces are code.";
    case "keyword":
      return `Rewrite without \`${t}\`: it is not on the allow-list for ${fileClass} files.`;
    case "certificate-shape":
      return `Regenerate this file with the tool that wrote it instead of editing it: a generated file holds only imports, \`open\`, \`namespace\`, \`def\`, \`noncomputable def\`, \`abbrev\`, \`theorem\` and \`by decide +kernel\`, and \`${t}\` is not part of that.`;
    case "lexical":
    case "ambiguous-token":
      return t;
  }
}
