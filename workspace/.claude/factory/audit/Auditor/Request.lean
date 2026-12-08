import Lean.Data.Json

/-!
The request: everything the gate asks the auditor to check, read from one JSON file.

The parser is strict on purpose. The request is the only channel through which names reach the
auditor, so an unknown key, a duplicate entry or a name that is not a plain dotted identifier is an
error, never something to guess about.
-/

namespace Auditor
open Lean

/-- A statement a theorem is expected to have: a constant, an application or a negation. -/
inductive TypeExpr where
  | const (name : Name)
  | app (fn : TypeExpr) (args : Array TypeExpr)
  | not (body : TypeExpr)
  deriving Inhabited

structure Obligation where
  id : String
  thm : Name
  type : TypeExpr
  /-- An optional obligation may be absent from the compiled modules; when present it is checked in full. -/
  optional : Bool
  /-- The one component module that must declare the theorem; `none` lets any component module. -/
  module : Option Name := none
  deriving Inhabited

structure Conjunction where
  of : Name
  parts : Array Name

structure ImportRule where
  module : Name
  mayImport : Array Name

/-- A constant of a written module that must be declared in one named component module. -/
structure DeclaredIn where
  constant : Name
  module : Name

structure Request where
  componentModules : Array Name
  frozenModules : Array Name
  kitModulePrefix : Name
  allowedAxioms : Array Name
  obligations : Array Obligation
  specConstants : Array Name
  declaredIn : Array DeclaredIn
  conjunction : Option Conjunction
  docs : Array Name
  importRules : Array ImportRule

namespace Request

/-- Roots a component module may not use: they belong to the toolchain. -/
def toolchainRoots : List Name := [`Init, `Std, `Lean, `Lake]

/-- Longest name the parser accepts, in characters. -/
def maxNameLength : Nat := 400

/-- Deepest nesting of a type expression the parser accepts. -/
def maxTypeDepth : Nat := 32

/--
A name as the request may spell it: components separated by dots, each one a plain Lean identifier
(first character a letter or `_`, then letters, digits, `_`, `'`, `!`, `?`). Guillemets, numeric
components and empty components are refused, so the text of a name determines its structure.
-/
def parseName (what s : String) : Except String Name := do
  if s.isEmpty then throw s!"{what}: empty name"
  if s.length > maxNameLength then throw s!"{what}: name longer than {maxNameLength} characters"
  let mut name := Name.anonymous
  for part in s.splitOn "." do
    match part.toList with
    | [] => throw s!"{what}: name {s.quote} has an empty component"
    | first :: rest =>
      unless isIdFirst first && rest.all isIdRest do
        throw s!"{what}: name {s.quote} is not a plain dotted identifier (guillemets, numeric components and other characters are refused)"
      name := .str name part
  return name

/-- Obligation ids end up in check ids and in the gate's one-line output: no spaces, no control characters. -/
def validId (s : String) : Bool :=
  !s.isEmpty && s.length ≤ 200 &&
    s.toList.all fun c => c.isAlphanum || c == '_' || c == '.' || c == ':' || c == '-'

private def fields (what : String) (allowed : List String) (j : Json) :
    Except String (String → Option Json) := do
  let .obj kvs := j | throw s!"{what}: expected an object"
  for (key, _) in kvs.toList do
    unless allowed.contains key do
      throw s!"{what}: unknown key {key.quote} (allowed: {", ".intercalate allowed})"
  return fun key => kvs.get? key

private def required (what key : String) (get : String → Option Json) : Except String Json :=
  match get key with
  | some j => pure j
  | none => throw s!"{what}: missing key {key.quote}"

private def asString (what : String) : Json → Except String String
  | .str s => pure s
  | _ => throw s!"{what}: expected a string"

private def asArray (what : String) : Json → Except String (Array Json)
  | .arr xs => pure xs
  | _ => throw s!"{what}: expected an array"

private def asBool (what : String) : Json → Except String Bool
  | .bool b => pure b
  | _ => throw s!"{what}: expected true or false"

private def nameOf (what : String) (j : Json) : Except String Name := do
  parseName what (← asString what j)

/-- An array of names with no entry twice: a repeated entry is always a mistake in the request. -/
private def namesOf (what : String) (j : Json) : Except String (Array Name) := do
  let mut out : Array Name := #[]
  for item in ← asArray what j do
    let name ← nameOf what item
    if out.contains name then throw s!"{what}: {name} is listed twice"
    out := out.push name
  return out

private partial def typeOf (what : String) (depth : Nat) (j : Json) : Except String TypeExpr := do
  if depth > maxTypeDepth then throw s!"{what}: type expression nested deeper than {maxTypeDepth}"
  match j with
  | .str s => return .const (← parseName what s)
  | .obj kvs =>
    match kvs.toList with
    | [("app", items)] =>
      let items ← asArray s!"{what}.app" items
      if items.size < 2 then throw s!"{what}.app: expected a function and at least one argument"
      let parsed ← items.mapM (typeOf what (depth + 1))
      return .app parsed[0]! (parsed.extract 1 parsed.size)
    | [("not", body)] => return .not (← typeOf what (depth + 1) body)
    | _ => throw s!"{what}: a type expression is a constant name, {"{"}\"app\": [...]{"}"} or {"{"}\"not\": ...{"}"}"
  | _ => throw s!"{what}: a type expression is a constant name, {"{"}\"app\": [...]{"}"} or {"{"}\"not\": ...{"}"}"

private def obligationOf (index : Nat) (j : Json) : Except String Obligation := do
  let what := s!"obligations[{index}]"
  let get ← fields what ["id", "theorem", "type", "optional", "module"] j
  let id ← asString s!"{what}.id" (← required what "id" get)
  unless validId id do
    throw s!"{what}.id: {id.quote} is not an id (letters, digits, _ . : - only, at most 200 characters)"
  let thm ← nameOf s!"{what}.theorem" (← required what "theorem" get)
  let type ← typeOf s!"{what}.type" 0 (← required what "type" get)
  let optional ← match get "optional" with
    | some j => asBool s!"{what}.optional" j
    | none => pure false
  let module ← match get "module" with
    | some j => some <$> nameOf s!"{what}.module" j
    | none => pure none
  return { id, thm, type, optional, module }

private def conjunctionOf (j : Json) : Except String Conjunction := do
  let get ← fields "conjunction" ["of", "parts"] j
  let of ← nameOf "conjunction.of" (← required "conjunction" "of" get)
  let parts ← namesOf "conjunction.parts" (← required "conjunction" "parts" get)
  if parts.isEmpty then throw "conjunction.parts: expected at least one part"
  return { of, parts }

private def importRuleOf (index : Nat) (j : Json) : Except String ImportRule := do
  let what := s!"importRules[{index}]"
  let get ← fields what ["module", "mayImport"] j
  let module ← nameOf s!"{what}.module" (← required what "module" get)
  let mayImport ← namesOf s!"{what}.mayImport" (← required what "mayImport" get)
  return { module, mayImport }

private def declaredInOf (index : Nat) (j : Json) : Except String DeclaredIn := do
  let what := s!"declaredIn[{index}]"
  let get ← fields what ["constant", "module"] j
  let constant ← nameOf s!"{what}.constant" (← required what "constant" get)
  let module ← nameOf s!"{what}.module" (← required what "module" get)
  return { constant, module }

private def optionalNames (key : String) (get : String → Option Json) : Except String (Array Name) :=
  match get key with
  | some j => namesOf key j
  | none => pure #[]

/-- Conditions that tie the parts of a request together. -/
private def validate (r : Request) : Except String Unit := do
  if r.componentModules.isEmpty then throw "componentModules: expected at least one module"
  if r.obligations.isEmpty then
    throw "obligations: expected at least one obligation (an audit without one says nothing about any theorem)"
  for m in r.componentModules do
    if r.kitModulePrefix.isPrefixOf m then
      throw s!"componentModules: {m} lies under the kit prefix {r.kitModulePrefix}"
    if toolchainRoots.contains m.getRoot then
      throw s!"componentModules: {m} uses a root reserved for the toolchain"
  for m in r.frozenModules do
    unless r.componentModules.contains m do
      throw s!"frozenModules: {m} is not listed in componentModules"
  let mut ids : Array String := #[]
  for o in r.obligations do
    if ids.contains o.id then throw s!"obligations: id {o.id.quote} is used twice"
    ids := ids.push o.id
  -- The module of a requirement is not held to componentModules here: a module that was not
  -- compiled declares nothing, so the check line of each constant fails and says where it is.
  let mut placed : Array Name := #[]
  for d in r.declaredIn do
    if placed.contains d.constant then throw s!"declaredIn: {d.constant} is listed twice"
    placed := placed.push d.constant
  let mut ruled : Array Name := #[]
  for rule in r.importRules do
    unless r.componentModules.contains rule.module do
      throw s!"importRules: {rule.module} is not listed in componentModules"
    if ruled.contains rule.module then throw s!"importRules: {rule.module} has two rules"
    ruled := ruled.push rule.module
    for m in rule.mayImport do
      unless r.componentModules.contains m do
        throw s!"importRules: {rule.module} may import {m}, which is not listed in componentModules"

def ofJson (j : Json) : Except String Request := do
  let get ← fields "request"
    ["componentModules", "frozenModules", "kitModulePrefix", "allowedAxioms", "obligations",
     "specConstants", "declaredIn", "conjunction", "docs", "importRules"] j
  let componentModules ← namesOf "componentModules" (← required "request" "componentModules" get)
  let frozenModules ← namesOf "frozenModules" (← required "request" "frozenModules" get)
  let kitModulePrefix ← nameOf "kitModulePrefix" (← required "request" "kitModulePrefix" get)
  let allowedAxioms ← namesOf "allowedAxioms" (← required "request" "allowedAxioms" get)
  let obligations ← (← asArray "obligations" (← required "request" "obligations" get)).mapIdxM
    fun index item => obligationOf index item
  let specConstants ← optionalNames "specConstants" get
  let docs ← optionalNames "docs" get
  let declaredIn ← match get "declaredIn" with
    | none => pure #[]
    | some j => (← asArray "declaredIn" j).mapIdxM fun index item => declaredInOf index item
  let conjunction ← match get "conjunction" with
    | none | some .null => pure none
    | some j => some <$> conjunctionOf j
  let importRules ← match get "importRules" with
    | none => pure #[]
    | some j => (← asArray "importRules" j).mapIdxM fun index item => importRuleOf index item
  let request : Request :=
    { componentModules, frozenModules, kitModulePrefix, allowedAxioms, obligations,
      specConstants, declaredIn, conjunction, docs, importRules }
  validate request
  return request

/-- Parses the text of a request file. Duplicate object keys are refused by the JSON parser itself. -/
def parse (text : String) : Except String Request := do
  let j ← (Json.parse text).mapError fun e => s!"not valid JSON ({e})"
  ofJson j

/-- One line saying what was asked, for the record. -/
def summary (r : Request) : String :=
  let optional := (r.obligations.filter (·.optional)).size
  s!"component modules: {r.componentModules.size} ({r.frozenModules.size} frozen); \
    obligations: {r.obligations.size} ({optional} optional); spec constants: {r.specConstants.size}; \
    declared-in requirements: {r.declaredIn.size}; \
    doc strings: {r.docs.size}; import rules: {r.importRules.size}; \
    conjunction: {if r.conjunction.isSome then "requested" else "not requested"}"

end Request

/-- Every constant a type expression names, each once, in order of appearance. `Not` is not among
them: the request never spells it, the auditor supplies it for a negation. -/
partial def TypeExpr.constants (e : TypeExpr) : Array Name :=
  let rec go (acc : Array Name) : TypeExpr → Array Name
    | .const n => if acc.contains n then acc else acc.push n
    | .app f args => args.foldl go (go acc f)
    | .not body => go acc body
  go #[] e

/-- Whether a type expression holds a negation anywhere. -/
partial def TypeExpr.hasNot : TypeExpr → Bool
  | .const _ => false
  | .app f args => f.hasNot || args.any (·.hasNot)
  | .not _ => true

/-- Prints a type expression the way Lean prints the matching compiled term. -/
partial def TypeExpr.toText : TypeExpr → String
  | .const n => toString n
  | .app f args => " ".intercalate ((f :: args.toList).map fun e =>
      match e with
      | .const n => toString n
      | other => s!"({other.toText})")
  | .not body =>
    match body with
    | .const n => s!"Not {n}"
    | other => s!"Not ({other.toText})"

end Auditor
