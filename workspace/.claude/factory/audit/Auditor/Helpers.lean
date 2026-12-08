import Lean.Compiler.ImplementedByAttr
import Lean.Compiler.Old
import Auditor.Loaded

/-!
The helper constants Lean itself generates for honest code, recognised by exact shape.

Every inductive type with two or more constructors gets `T.ctorIdx` (carrying `implemented_by`)
and an unsafe `T.ctorIdx._impl`; every recursive definition `f` gets a partial `f._unsafe_rec`.
A check that fails on these fails all honest code. A check that waves through anything with such
a name can be walked around: `set_option genCtorIdx false` lets a file write its own `T.ctorIdx`,
and a hand-written `f._unsafe_rec` is what the compiler runs in place of `f`. So the shape of
each helper is checked, not just its name.
-/

namespace Auditor
open Lean

private def stripForalls : Nat → Expr → Option Expr
  | 0, e => some e
  | n + 1, .forallE _ _ body _ => stripForalls n body
  | _, _ => none

private def stripLambdas : Expr → Expr
  | .lam _ _ body _ => stripLambdas body
  | e => e

private def sameModule (l : Loaded) (a b : Name) : Bool :=
  match l.moduleOf a, l.moduleOf b with
  | some m, some m' => m == m'
  | _, _ => false

/-- An inductive type for which Lean generates the `ctorIdx` pair: two or more constructors. -/
private def enumLike (l : Loaded) (type : Name) : Option InductiveVal :=
  match l.find? type with
  | some (.inductInfo iv) => if iv.ctors.length ≥ 2 then some iv else none
  | _ => none

/-- The value Lean gives `T.ctorIdx`: `fun … x => T.casesOn … x (fun … => 0) (fun … => 1) …`. -/
private def ctorIdxValueShape (type : Name) (iv : InductiveVal) (value : Expr) : Bool :=
  let body := stripLambdas value
  let args := body.getAppArgs
  let major := iv.numParams + 1 + iv.numIndices
  let n := iv.ctors.length
  body.getAppFn.isConstOf (.str type "casesOn") && args.size == major + 1 + n &&
    args[major]! == .bvar 0 &&
    (List.range n).all fun i => stripLambdas args[major + 1 + i]! == .lit (.natVal i)

/-- The type Lean gives `T.ctorIdx`: `∀ params indices, T … → Nat`. -/
private def ctorIdxTypeShape (type : Name) (iv : InductiveVal) (declType : Expr) : Bool :=
  match stripForalls (iv.numParams + iv.numIndices) declType with
  | some (.forallE _ domain (.const ``Nat []) _) => domain.getAppFn.isConstOf type
  | _ => false

/-- The value Lean gives `T.ctorIdx._impl`: `fun … x => getObjTagNat x`. -/
private def ctorIdxImplValueShape (value : Expr) : Bool :=
  match stripLambdas value with
  | .app (.app (.const ``getObjTagNat _) _) (.bvar 0) => true
  | _ => false

/-- `T.ctorIdx` and `T.ctorIdx._impl` exactly as Lean generates them for the inductive type `T`. -/
private def generatedCtorIdxPair (l : Loaded) (type : Name) : Bool :=
  let idx := Name.str type "ctorIdx"
  let impl := Name.str idx "_impl"
  match enumLike l type, l.find? idx, l.find? impl with
  | some iv, some (.defnInfo d), some (.defnInfo i) =>
    d.safety == .safe && d.levelParams == iv.levelParams &&
      ctorIdxTypeShape type iv d.type && ctorIdxValueShape type iv d.value &&
      Compiler.getImplementedBy? l.env idx == some impl &&
      i.safety == .unsafe && i.levelParams == d.levelParams && i.type == d.type &&
      ctorIdxImplValueShape i.value &&
      sameModule l idx type && sameModule l impl type
  | _, _, _ => false

/-- `f._unsafe_rec` exactly as Lean generates it beside a recursive, safe definition `f`. -/
private def generatedUnsafeRec (l : Loaded) (name : Name) (ci : ConstantInfo) : Bool :=
  match name, ci with
  | .str f "_unsafe_rec", .defnInfo d =>
    d.safety == .partial &&
      (match l.find? f with
       | some (.defnInfo fd) =>
         fd.safety == .safe && fd.type == d.type && fd.levelParams == d.levelParams
       | _ => false) &&
      sameModule l name f
  | _, _ => false

/-- The constructor names avoid `ctorIdx`: Lean generates a function of that name for this very type. -/
inductive HelperKind where
  | constructorIndex
  | constructorIndexImpl
  | unsafeRec

/-- Which generated helper a constant is, if it is one. -/
def generatedHelper? (l : Loaded) (name : Name) (ci : ConstantInfo) : Option HelperKind :=
  match name with
  | .str (.str type "ctorIdx") "_impl" => if generatedCtorIdxPair l type then some .constructorIndexImpl else none
  | .str type "ctorIdx" => if generatedCtorIdxPair l type then some .constructorIndex else none
  | .str _ "_unsafe_rec" => if generatedUnsafeRec l name ci then some .unsafeRec else none
  | _ => none

/-- The compiler runs `f._unsafe_rec` in place of `f` whoever declared it, so the name is reserved. -/
def usesReservedName (name : Name) : Bool :=
  (Compiler.isUnsafeRecName? name).isSome

/-- The syntax object Lean stores for a default tactic such as `(h : p := by decide)`. -/
def isAutoParamHelper (name : Name) (ci : ConstantInfo) : Bool :=
  let named := match name with
    | .str _ last => last == "_autoParam" || last.startsWith "_auto_"
    | _ => false
  named && (ci matches .defnInfo _) && !ci.isUnsafe && ci.type == .const ``Lean.Syntax []

end Auditor
