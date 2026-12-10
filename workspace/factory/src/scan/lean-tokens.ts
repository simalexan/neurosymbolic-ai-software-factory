// GENERATED DATA. Do not edit by hand.
// The token table of Lean 4.36.0 for a file that imports Init and Std: every reserved keyword and
// every symbol the parser matches by longest prefix. Lean's lexer cannot be reproduced without it:
// `x <-- y` holds the token `<-` and no comment, and `sorry'` is an identifier while `sorry` is not.
// Source: tests/lean/scan/fixtures/Dump.lean, whose output is tests/scan/fixtures/lean/parser-tables-4.36.0.txt.
// tests/scan/token-table.test.ts checks this list against that file, and tests/lean/scan/ re-runs
// the dump on the pinned toolchain, so a toolchain change shows up as a failing test.

export const LEAN_TOOLCHAIN = "leanprover/lean4:v4.36.0";

export const LEAN_TOKENS: readonly string[] = [
  "!", "!=", "!~>", "#", "#[", "#check", "#check_assertions", "#check_failure", "#check_simp", "#check_tactic",
  "#check_tactic_failure", "#discr_tree_key", "#discr_tree_simp_key", "#dump_async_env_state", "#eval", "#eval!",
  "#exit", "#grind_lint", "#guard", "#guard_expr", "#guard_msgs", "#guard_panic", "#import_path", "#info_trees",
  "#print", "#reduce", "#show_deprecated_modules", "#synth", "#time", "#v[", "#version", "#where", "#with_exporting",
  "$", "%", "%[", "&", "&&", "&&&", "(", ")", "*", "*...", "*...*", "*...<", "*...=", "*>", "+", "++", ",", ",*",
  ",*,?", ",+", ",+,?", "-", "->", ".", ".(", "..", "...", "...*", "...<", "...=", ".{", "/", "/-!", "/--", "//",
  "/\\", ":", "::", ":=", ":=~", ":=ₐ", ":=ₛ", ":~", ":ₐ", ":ₛ", ";", ";*", "<", "<$>", "<&&>", "<&>", "<*", "<*>",
  "<+:", "<-", "<->", "<...", "<...*", "<...<", "<...=", "<:+", "<:+:", "<;>", "<<<", "<=", "<=<", "<|", "<|>",
  "<||>", "=", "=/=", "=<<", "==", "=>", "=?=", "=~", "=ₐ", "=ₛ", ">", ">=", ">=>", ">>", ">>=", ">>>", "?", "@",
  "@&", "@[", "EStack⟨", "Macro.trace[", "Prop", "Sort", "StateRefT", "Type", "[", "\\", "\\/", "]", "]'", "^", "^^",
  "^^^", "_", "`", "`(", "`(binderPred|", "`(conv|", "`(grind_filter|", "`(grind_mod|", "`(grind_ref|", "`(grind|",
  "`(mcasesPat|", "`(mintroPat|", "`(mrefinePat|", "`(mrevertPat|", "`(rawStx|", "`(rcasesPat|", "`(rintroPat|",
  "`(sym_discharger|", "`(sym_dsimp_field|", "`(sym_dsimproc|", "`(sym_simp_field|", "`(sym_simproc|", "`(tactic|",
  "`(vcgenDischarge|", "abbrev", "add_decl_doc", "assert!", "assert_not_exists", "assert_not_imported", "at",
  "attribute", "axiom", "bif", "binder_predicate", "binop%", "binop_lazy%", "binrel%", "binrel_no_prop%", "break",
  "builtin_cbv_simproc", "builtin_cbv_simproc_decl", "builtin_cbv_simproc_pattern%", "builtin_dsimproc",
  "builtin_dsimproc_decl", "builtin_grind_propagator", "builtin_initialize", "builtin_simproc",
  "builtin_simproc_decl", "builtin_simproc_pattern%", "by", "by?", "by_elab", "calc", "catch", "cbv_eval",
  "cbv_simproc", "cbv_simproc_decl", "cbv_simproc_pattern%", "class", "clear%", "coinductive",
  "coinductive_fixpoint", "continue", "contract_eposts%", "date(", "datespec(", "datetime(", "dbg_trace",
  "debug_assert!", "decl_name%", "declare_bitwise_int_theorems", "declare_bitwise_uint_theorems",
  "declare_decidable_int_quantifiers", "declare_decidable_uint_quantifiers", "declare_int_theorems",
  "declare_simp_like_tactic", "declare_syntax_cat", "declare_uint_theorems", "decreasing_by", "def",
  "default_or_ofNonempty%", "deprecated_module", "deprecated_syntax", "deriving", "do", "docs_to_verso", "dsimproc",
  "dsimproc_decl", "elab", "elabToSyntax%", "elab_rules", "else", "end", "ensure_expected_type%", "ensure_type_of%",
  "estack⟨", "eval_prec", "eval_prio", "exact?%", "example", "exists", "export", "extends", "f!", "finally", "for",
  "for_in%", "for_in'%", "forall", "from", "fun", "gen_injective_theorems%", "generalizing", "grind_annotated",
  "grind_pattern", "grind_propagator", "have", "haveI", "hiding", "idbg", "if", "import", "in", "include",
  "include_str", "inductive", "inductive_fixpoint", "inferInstanceAs", "infix", "infixl", "infixr",
  "init_grind_norm", "init_quot", "initialize", "instance", "leading_parser", "leftact%", "let", "letI",
  "let_delayed", "let_expr", "let_fun", "let_mvar%", "let_tmp", "let_λ", "local", "logNamedError", "logNamedErrorAt",
  "logNamedWarning", "logNamedWarningAt", "macro", "macro_rules", "match", "match_expr", "matches", "max_prec",
  "meta", "mod_cast", "monotonicity_by", "mut", "mutual", "namespace", "nat_lit", "no_error_if_unused%",
  "no_implicit_lambda%", "no_index", "nofun", "nomatch", "noncomputable", "nonrec", "norm_cast_add_elim", "notation",
  "offset(", "omit", "opaque", "open", "panic!", "partial", "partial_fixpoint", "postfix", "prefix", "println!",
  "private", "private_decl%", "protected", "public", "recall", "recall?", "recommended_spelling",
  "register_error_explanation", "register_sym_dsimp", "register_sym_simp", "register_tactic_tag",
  "register_try?_tactic", "renaming", "repeat", "reset_grind_attrs%", "return", "rightact%", "run_cmd", "run_elab",
  "run_meta", "s!", "satisfies_binder_pred%", "scoped", "seal", "section", "sepBy(", "sepBy1(",
  "set_library_suggestions", "set_option", "show", "show_term", "show_term_elab", "simproc", "simproc_decl",
  "simproc_pattern%", "sorry", "struct_inst_default%", "structure", "suffices", "syntax", "tactic_alt",
  "tactic_extension", "tactic_name", "tactic_tag", "termination_by", "termination_by?", "then", "theorem",
  "throwNamedError", "throwNamedErrorAt", "time(", "timezone(", "trailing_parser", "try", "type_of%", "unicode(",
  "unif_hint", "universe", "unless", "unlock_limits", "unop%", "unreachable!", "unsafe", "unseal", "until", "using",
  "using!", "value_of%", "variable", "wait_for_expected_type%", "wait_if_contains_mvar%",
  "wait_if_type_contains_mvar%", "wait_if_type_mvar%", "where", "while", "with", "with_decl_name%",
  "with_weak_namespace", "without_expected_type", "zoned(", "{", "|", "|*", "|>", "|>.", "||", "|||", "}", "~", "~>",
  "~~~", "¬", "·", "×", "×'", "Σ", "Σ'", "λ", "•", "‹", "›", "⁻¹", "←", "↑", "→", "→ₑ", "↓", "↔", "↥", "↦", "⇐", "⇑",
  "⇒", "∀", "∃", "∅", "∈", "∉", "∎", "∘", "∣", "∧", "∧ₑ", "∨", "∩", "∪", "≈", "≍", "≟", "≠", "≤", "≥", "⊂", "⊃", "⊆",
  "⊇", "⊕", "⊕'", "⊢", "⋯", "⌜", "⌝", "□", "▸", "⟨", "⟩", "⦃", "⦄",
];
