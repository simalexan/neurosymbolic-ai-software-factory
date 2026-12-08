/-! Honest code: recursive, nested, mutual and indexed inductive types. Calibrates `flags` and `tables`. -/
namespace Inductives
inductive Tree where
  | leaf
  | node (l : Tree) (v : Nat) (r : Tree)
  deriving DecidableEq, Repr, BEq, Inhabited

/-- Nested inductive. -/
inductive Rose where
  | node : Nat → List Rose → Rose

mutual
  inductive Ev : Nat → Prop
    | zero : Ev 0
    | succ : Od n → Ev (n + 1)
  inductive Od : Nat → Prop
    | succ : Ev n → Od (n + 1)
end

mutual
  inductive A where
    | base
    | ofB (b : B)
  inductive B where
    | ofA (a : A)
end

inductive Vec (α : Type) : Nat → Type where
  | nil : Vec α 0
  | cons : α → Vec α n → Vec α (n + 1)

inductive Reach : Nat → Nat → Prop where
  | refl (n : Nat) : Reach n n
  | step {a b : Nat} : Reach a b → Reach a (b + 1)

inductive Expr where
  | num (n : Nat)
  | add (a b : Expr)
  | neg (a : Expr)
  deriving DecidableEq, Repr

inductive Opt (α : Type) where
  | none
  | some (a : α)
  deriving DecidableEq, Repr

theorem ev2 : Ev 2 := .succ (.succ .zero)
end Inductives
