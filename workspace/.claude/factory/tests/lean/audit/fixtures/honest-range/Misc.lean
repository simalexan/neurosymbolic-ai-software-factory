/-! Honest code: abbreviations, private and protected names, default arguments, default tactics, literals. -/
namespace Misc
abbrev Id' := Nat
def Pred (n : Nat) : Prop := n > 3
instance (n : Nat) : Decidable (Pred n) := by unfold Pred; infer_instance
abbrev Bad (n : Nat) : Prop := n = 7
@[reducible] def R := Nat
@[inline] def twice (f : Nat → Nat) (x : Nat) : Nat := f (f x)
protected def myDouble (n : Nat) : Nat := 2 * n
private def hidden (n : Nat) : Nat := n + 1
def useHidden (n : Nat) : Nat := hidden n
def withDefault (n : Nat := 3) : Nat := n
def optParam' (n : Nat) (_h : n > 0 := by decide) : Nat := n
structure Bounded where
  n : Nat
  small : n < 10 := by decide
/-- A doc string. -/
def documented : Nat := 1
def str : String := "hello"
def chr : Char := 'a'
def lst : List Nat := [1, 2, 3]
def arr : Array Nat := #[1, 2, 3]
def opt : Option Nat := some 1
def pair : Nat × Bool := (1, true)
def fn : Nat → Nat := fun x => x + 1
def big : Nat := 123456789012345678901234567890
def ite' (b : Bool) : Nat := if b then 1 else 2
def mat (n : Nat) : Nat := match n with | 0 => 1 | _ => 2
def lt (a b : Nat) : Bool := decide (a < b)
theorem pred5 : Pred 5 := by decide
example : Pred 4 := by decide
section
variable (n : Nat)
def inSection : Nat := n + 1
end
open List in
def usesOpen : Nat := length [1]
def letDef : Nat := let x := 2; x + x
def haveDef : Nat := have : 1 = 1 := rfl; 3
structure Late where
  a : Nat
deriving instance Repr, DecidableEq for Late
instance : Inhabited (Nat → Nat) := ⟨id⟩
def sortDef (xs : List Nat) : List Nat := xs.mergeSort
/-- A closed statement, so the fixture has one obligation to check. -/
def Claim : Prop := 2 + 2 = 4
theorem claim_holds : Misc.Claim := rfl
end Misc
