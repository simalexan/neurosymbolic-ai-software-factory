// Names a table may not use, because the generated Table.lean would not compile, would mean
// something else, or would be refused by the scan. Data only.
//
// Where each list comes from (Lean 4.36.0, checked by compiling a table per name):
// - LEAN_WORDS: every token of Lean's token table that has the shape of a column or value name.
//   As a field name each one fails to parse. tests/connect/table-scan.test.ts compares this list
//   with the token table the scan part keeps (src/scan/lean-tokens.ts).
// - GENERATED_WORDS: names Lean itself declares for every inductive type or structure
//   (`rec`, `casesOn`, `mk`, ...). A constructor or field of that name is a redeclaration.
// - SCAN_WORDS: identifiers the scan refuses wherever they stand (`stop` is a tactic that leaves
//   a hole). A value called `stop` would compile and then fail the gate's scan.
// - RESERVED_TYPE_NAMES: Lean's capitalised tokens; the three structures the generator declares;
//   and the four root names the generated text refers to, which an enum of the same name inside
//   `namespace Table` would shadow.
//
// A name that is refused here by mistake costs a rename. A name that is missed here fails closed:
// Table.lean does not compile, or the scan refuses it, and the gate is red.

function words(text: string): ReadonlySet<string> {
  return new Set(text.split(/\s+/).filter((word) => word !== ""));
}

export const LEAN_WORDS: ReadonlySet<string> = words(`
  abbrev at attribute axiom bif break by calc catch class coinductive continue def deriving do
  dsimproc elab else end example exists export extends finally for forall from fun generalizing
  have haveI hiding idbg if import in include inductive inferInstanceAs infix infixl infixr
  initialize instance let letI local logNamedError logNamedErrorAt logNamedWarning
  logNamedWarningAt macro match matches meta mut mutual namespace nofun nomatch noncomputable
  nonrec notation omit opaque open partial postfix prefix private protected public recall renaming
  repeat return scoped seal section show simproc sorry structure suffices syntax then theorem
  throwNamedError throwNamedErrorAt try universe unless unsafe unseal until using variable where
  while with
`);

export const GENERATED_WORDS: ReadonlySet<string> = words("rec recOn casesOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat mk");

export const SCAN_WORDS: ReadonlySet<string> = words(`
  admit csimp extern impossible lcProof lcUnreachable native ptrAddrUnsafe skipKernelTC sorryAx
  stop unsafeBaseIO unsafeCast unsafeEIO unsafeIO
`);

export const RESERVED_TYPE_NAMES: ReadonlySet<string> = words("Prop Sort Type StateRefT Input Output Row Bool Nat List DecidableEq");

/** Why a column or enum value may not be called `name`, or null when it may. */
export function reservedWordProblem(name: string): string | null {
  if (LEAN_WORDS.has(name)) return "it is a reserved word of Lean";
  if (GENERATED_WORDS.has(name)) return "Lean declares that name itself for every type";
  if (SCAN_WORDS.has(name)) return "the scan refuses that word in every Lean file";
  return null;
}

/** Why an enum may not be called `name`, or null when it may. */
export function reservedTypeProblem(name: string): string | null {
  return RESERVED_TYPE_NAMES.has(name) ? "the generated Table.lean uses that name for something else" : null;
}
