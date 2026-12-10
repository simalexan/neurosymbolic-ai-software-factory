/-! Honest code: derived instances on larger types. From ten constructors on Lean derives them another way. -/
namespace Derived
inductive Msg where
  | created (id : Nat)
  | paid (id : Nat) (amount : Nat)
  | refunded (id : Nat) (amount : Nat) (reason : Bool)
  | failed (id : Nat)
  | cancelled
  | expired (id : Nat) (late : Bool)
  | disputed (id : Nat)
  deriving DecidableEq, BEq, Ord, Repr, Hashable, Inhabited

inductive Enum30 where
  | a0 | a1 | a2 | a3 | a4 | a5 | a6 | a7 | a8 | a9
  | b0 | b1 | b2 | b3 | b4 | b5 | b6 | b7 | b8 | b9
  | c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7 | c8 | c9
  deriving DecidableEq, BEq, Ord, Repr, Hashable, Inhabited

structure Wide where
  f1 : Nat
  f2 : Bool
  f3 : Nat
  f4 : Option Nat
  f5 : List Nat
  f6 : Enum30
  f7 : Msg
  f8 : Nat × Bool
  deriving DecidableEq, BEq, Repr, Hashable, Inhabited

structure A where
  x : Nat
  deriving DecidableEq, Repr
structure B where
  y : Nat
  deriving DecidableEq, Repr
structure C extends A, B where
  z : Nat
  deriving DecidableEq, Repr

class Shape (α : Type) where
  area : α → Nat
class Solid (α : Type) extends Shape α where
  volume : α → Nat
instance : Solid Nat := { area := id, volume := id }

inductive Param (α : Type) (n : Nat) where
  | one (a : α)
  | two (a b : α) (h : n > 0)
  deriving Repr

inductive Wrapper where
  | mk (m : Msg) (w : Wide)
  deriving DecidableEq, Repr, Nonempty

structure Record (α : Type) where
  val : α
  tag : Nat
  deriving DecidableEq, Repr, BEq, Hashable, Ord, Inhabited, Nonempty

def Msg.id? : Msg → Option Nat
  | .created id | .paid id _ | .refunded id _ _ | .failed id | .expired id _ | .disputed id => some id
  | .cancelled => none

def classify (m : Msg) (e : Enum30) : Nat :=
  match m, e with
  | .paid _ a, .a0 => a
  | .cancelled, _ => 0
  | _, .c9 => 9
  | _, _ => 1

theorem msg_ne : Msg.created 1 ≠ Msg.failed 1 := by decide
theorem enum_ne : Enum30.a0 ≠ Enum30.c9 := by decide
theorem wide_eq (w : Wide) : w = w := rfl
inductive Many where
  | k0 (n : Nat) (b : Bool)
  | k1 (n : Nat) (b : Bool)
  | k2 (n : Nat) (b : Bool)
  | k3 (n : Nat) (b : Bool)
  | k4 (n : Nat) (b : Bool)
  | k5 (n : Nat) (b : Bool)
  | k6 (n : Nat) (b : Bool)
  | k7 (n : Nat) (b : Bool)
  | k8 (n : Nat) (b : Bool)
  | k9 (n : Nat) (b : Bool)
  | k10 (n : Nat) (b : Bool)
  | k11 (n : Nat) (b : Bool)
  deriving DecidableEq, BEq, Ord, Repr, Hashable, Inhabited

theorem many_ne : Many.k0 1 true ≠ Many.k11 1 true := by decide

instance : LT Msg := ltOfOrd
theorem ord_ex : compare (Msg.created 1) (Msg.created 2) = .lt := by decide
end Derived
