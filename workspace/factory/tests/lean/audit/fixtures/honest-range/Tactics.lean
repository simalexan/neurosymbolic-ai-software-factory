import Recursion
import Structures
/-! Honest code: more tactics, among them the ones that record what they generated (`fun_induction`). -/
namespace Tactics
inductive Color' where | r | g deriving DecidableEq
open Recursion Inductives Structures

theorem f1 (n : Nat) : halve n ≤ n := by
  fun_induction halve n <;> omega
theorem f2 (n : Nat) : fib n ≥ 0 := by
  fun_cases fib n <;> omega
theorem f3 (a b : Nat) : gcd' a b ≥ 0 := by
  induction a, b using gcd'.induct <;> omega
theorem g1 (a b c : Nat) (h1 : a = b) (h2 : b = c) : a = c := by grind
theorem g2 (xs : List Nat) : (xs ++ []).length = xs.length := by grind
theorem g3 (p : Point) : (p + p).x = p.x + p.x := by grind [add_x]
theorem c1 : fib 12 = 144 := by decide_cbv
theorem c2 : isEven 10 = true := by cbv
theorem a1 (a b c : Nat) : a + b + c = c + b + a := by ac_rfl
theorem a2 (a b : Nat) : a * b = b * a := by ac_rfl
theorem n1 (a b : Nat) (h : (a : Int) = b) : a = b := by norm_cast at h
theorem n2 (a b : Nat) : ((a + b : Nat) : Int) = a + b := by push_cast; rfl
theorem o1 (x y : Int) (h : 2 * x + 1 = 2 * y) : False := by omega
theorem b1 (x y : BitVec 8) : x + y = y + x := by bv_omega
theorem cv (a b : Nat) : (a + b) + 0 = b + a := by
  conv => lhs; rw [Nat.add_zero]
  exact Nat.add_comm a b
theorem ex1 (f g : Nat → Nat) (h : ∀ x, f x = g x) : f = g := by ext x; exact h x
theorem inj1 (a b : Nat) (h : some a = some b) : a = b := by injection h
theorem gen (n : Nat) : n + 0 = n + 0 := by generalize n + 0 = m; rfl
theorem cs (t : Tree) : t = t := by cases t <;> rfl
theorem ind2 (t : Tree) : Tree.size t = Tree.size t := by
  induction t with
  | leaf => rfl
  | node l v r ihl ihr => rfl
theorem sa (a b : Nat) (h : a ≤ b) : a < b + 1 := by simp +arith [h]
theorem nf (h : (1 : Nat) = 2) : False := nomatch h
theorem nfun : ¬ ((1 : Nat) = 2) := nofun
theorem lia1 (a b : Nat) (h : a < b) : a + 1 ≤ b := by lia
theorem ar (xs : Array Nat) (i : Nat) (h : i < xs.size) : xs[i] = xs[i] := by rfl
theorem ge (xs : List Nat) (h : 0 < xs.length) : xs[0] = xs[0] := rfl
theorem dsimp1 (n : Nat) : (fun x => x + 0) n = n := by dsimp
theorem deltaT : Recursion.sumTo 0 = 0 := by delta Recursion.sumTo; rfl
theorem rwT (n : Nat) : sumTo.go 0 n = n := by rw [sumTo.go]
theorem sp (n : Nat) : (match n with | 0 => 1 | _ + 1 => 2) > 0 := by split <;> decide
theorem cong1 (f : Nat → Nat) (a b : Nat) (h : a = b) : f a = f b := by congr
theorem ap (p q : Prop) (hp : p) (hq : q) : p ∧ q := by and_intros <;> assumption
theorem su (a b : Nat) (h : a = b) : b = a := by subst h; rfl
theorem ext2 (p q : Point) (hx : p.x = q.x) (hy : p.y = q.y) : p = q := by
  cases p; cases q; simp_all
theorem trv : True ∧ True := by exact ⟨by trivial, by trivial⟩
theorem aes (p q : Prop) (hp : p) (hq : q) : q ∧ p := by exact ⟨‹q›, ‹p›⟩
theorem cl (n : Nat) : n = 0 ∨ n > 0 := by rcases n with _ | m <;> simp
theorem mv (xs : List Nat) : xs.reverse.reverse = xs := by simp
theorem dec1 : ∀ c : Color', c = c := by intro c; cases c <;> rfl
theorem exU : ∃ n : Nat, n > 2 := by exists 3
theorem rep (n : Nat) : n + 0 + 0 + 0 = n := by repeat rw [Nat.add_zero]
theorem fst (n : Nat) : n = n := by first | omega | rfl
theorem chg (n : Nat) : n + 0 = n := by change n = n; rfl
theorem sfy (n : Nat) (h : n > 0) : n ≥ 1 := by suffices n ≥ 1 from this; omega
theorem spz (f : Nat → Nat) (h : ∀ x, f x = x) : f 2 = 2 := by specialize h 2; exact h
theorem getE (xs : Array Nat) (h : xs.size = 3) : xs[2] = xs[2] := rfl
theorem wfInd (m n : Nat) : ack m n > 0 := by
  fun_induction ack m n <;> omega
theorem mutInd (n : Nat) : isEven n = isEven n := by
  apply isEven.induct (motive_1 := fun m => isEven m = isEven m) (motive_2 := fun m => isOdd m = isOdd m) <;> intros <;> rfl
/-- `ProofStyles` unfolds `gcd'` and `halve` too. Lean generates the lemmas for that on demand, in
each of the two modules, so both declare the same theorems. -/
theorem unfolds_again : gcd' 4 6 = 2 ∧ halve 0 = 0 := by
  constructor
  · simp [gcd']
  · unfold halve; simp
end Tactics
