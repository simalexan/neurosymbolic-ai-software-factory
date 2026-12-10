import Inductives
/-! Honest code: structural, well-founded, mutual and nested recursion, loops. Calibrates `flags` and `tables`. -/
namespace Recursion
open Inductives

def Tree.size : Tree → Nat
  | .leaf => 0
  | .node l _ r => Tree.size l + 1 + Tree.size r

def gcd' (a b : Nat) : Nat :=
  if h : b = 0 then a else
    have : a % b < b := Nat.mod_lt _ (Nat.pos_of_ne_zero h)
    gcd' b (a % b)
termination_by b

/-- Recursion through a nested inductive type. -/
def Rose.size : Rose → Nat
  | .node _ children => 1 + sizeAll children
where
  sizeAll : List Rose → Nat
    | [] => 0
    | r :: rs => Rose.size r + sizeAll rs

def halve (n : Nat) : Nat := if h : n < 2 then 0 else 1 + halve (n - 2)
termination_by n
decreasing_by omega

mutual
def isEven : Nat → Bool
  | 0 => true
  | n + 1 => isOdd n
def isOdd : Nat → Bool
  | 0 => false
  | n + 1 => isEven n
end

mutual
def evenWf (n : Nat) : Bool := if h : n = 0 then true else oddWf (n - 1)
termination_by n
decreasing_by omega
def oddWf (n : Nat) : Bool := if h : n = 0 then false else evenWf (n - 1)
termination_by n
decreasing_by omega
end

def Expr.eval : Expr → Int
  | .num n => n
  | .add a b => Expr.eval a + Expr.eval b
  | .neg a => - Expr.eval a

def sumTo (n : Nat) : Nat := go n 0
where
  go : Nat → Nat → Nat
    | 0, acc => acc
    | k + 1, acc => go k (acc + k + 1)

def countDown (n : Nat) : List Nat :=
  let rec loop : Nat → List Nat → List Nat
    | 0, acc => 0 :: acc
    | k + 1, acc => loop k ((k + 1) :: acc)
  loop n []

def fib : Nat → Nat
  | 0 => 0
  | 1 => 1
  | n + 2 => fib n + fib (n + 1)

/-- Boolean membership by structural recursion, with a decidable-equality argument. -/
def elemB {α : Type} [DecidableEq α] (a : α) : List α → Bool
  | [] => false
  | b :: bs => if a = b then true else elemB a bs

theorem mem_of_elemB {α : Type} [DecidableEq α] {a : α} {l : List α} :
    elemB a l = true → a ∈ l := by
  induction l with
  | nil => intro h; simp [elemB] at h
  | cons b bs ih =>
    intro h
    unfold elemB at h
    by_cases hab : a = b
    · subst hab; exact List.mem_cons_self ..
    · simp only [hab, ite_false] at h; exact List.mem_cons_of_mem _ (ih h)

/-- A search that need not end, defined as a least fixed point: sound, and no `partial def`. -/
def findFrom (p : Nat → Bool) (n : Nat) : Option Nat :=
  if p n then some n else findFrom p (n + 1)
partial_fixpoint

def ack : Nat → Nat → Nat
  | 0, n => n + 1
  | m + 1, 0 => ack m 1
  | m + 1, n + 1 => ack m (ack (m + 1) n)
termination_by m n => (m, n)

def runList (step : Nat → Bool → Nat) (s : Nat) : List Bool → Nat
  | [] => s
  | c :: cs => runList step (step s c) cs

def useFor (xs : List Nat) : Nat := Id.run do
  let mut acc := 0
  for x in xs do
    acc := acc + x
  return acc

def whileLoop (n : Nat) : Nat := Id.run do
  let mut i := 0
  let mut acc := 0
  while i < n do
    acc := acc + i
    i := i + 1
  return acc

theorem gcd_ex : gcd' 12 18 = 6 := by decide +kernel
theorem fib_ex : fib 10 = 55 := by decide
theorem size_leaf : Tree.size .leaf = 0 := rfl
theorem isEven4 : isEven 4 = true := rfl
end Recursion
