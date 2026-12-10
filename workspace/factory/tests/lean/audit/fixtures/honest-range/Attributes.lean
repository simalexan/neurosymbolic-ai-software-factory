import Structures
/-! Honest code: the attributes proofs commonly use. Each leaves an extension table that must be allowed. -/
namespace Attributes
open Structures

/-- Section doc. -/
@[ext] structure P2 where
  a : Nat
  b : Nat

@[ext] theorem point_ext' (p q : Point) (hx : p.x = q.x) (hy : p.y = q.y) : p = q := by
  cases p; cases q; simp_all

/-- Multiplying by one changes nothing. -/
@[simp] theorem s1 (n : Nat) : n * 1 = n := Nat.mul_one n
@[simp ↓] theorem s2 (n : Nat) : 1 * n = n := Nat.one_mul n
def dbl (n : Nat) : Nat := n + n
@[grind =] theorem g1 (n : Nat) : dbl n = n + n := rfl
@[grind] def tri (n : Nat) : Nat := dbl n + n
def Rel (a b : Nat) : Prop := a = b
@[refl] theorem rel_refl (a : Nat) : Rel a a := rfl
@[symm] theorem rel_symm {a b : Nat} (h : Rel a b) : Rel b a := h.symm
instance : Trans Rel Rel Rel := ⟨fun h1 h2 => h1.trans h2⟩
@[congr] theorem my_congr (a b : Nat) (h : a = b) : a + 1 = b + 1 := by rw [h]
@[elab_as_elim] theorem my_ind {motive : Nat → Prop} (n : Nat) (z : motive 0) (s : ∀ k, motive k → motive (k + 1)) : motive n := by
  induction n with
  | zero => exact z
  | succ k ih => exact s k ih
@[match_pattern] def mkP (a b : Nat) : P2 := ⟨a, b⟩
@[coe] def natToP (n : Nat) : P2 := ⟨n, n⟩
instance : Coe Nat P2 := ⟨natToP⟩
@[default_instance] instance : OfNat P2 0 := ⟨⟨0, 0⟩⟩
@[specialize] def mapTwice (f : Nat → Nat) (xs : List Nat) : List Nat := (xs.map f).map f
@[deprecated s1 (since := "2026-01-01")] theorem old_s1 (n : Nat) : n * 1 = n := Nat.mul_one n
@[irreducible] def secret : Nat := 42
@[reducible] def open' : Nat := 42
@[inline] def inl (n : Nat) : Nat := n
@[noinline] def noinl (n : Nat) : Nat := n
@[always_inline, inline] def ainl (n : Nat) : Nat := n
@[macro_inline] def minl (a b : Bool) : Bool := a && b
@[inherit_doc s1] theorem s1' (n : Nat) : n * 1 = n := Nat.mul_one n
@[induction_eliminator] theorem nat_ind' {motive : Nat → Prop} (zero : motive 0) (succ : ∀ k, motive k → motive (k + 1)) (n : Nat) : motive n := by
  induction n with
  | zero => exact zero
  | succ k ih => exact succ k ih
@[simp, norm_cast] theorem cast_add' (a b : Nat) : ((a + b : Nat) : Int) = (a : Int) + (b : Int) := Int.natCast_add a b
instance (priority := low) lowInst : Inhabited P2 := ⟨⟨0, 0⟩⟩
attribute [local simp] Nat.add_comm in
theorem uses_local (a b : Nat) : a + b = b + a := by simp
attribute [simp] Rel
theorem rel_simp (a : Nat) : Rel a a := by simp
@[pp_nodot] def P2.sum (p : P2) : Nat := p.a + p.b
@[pp_using_anonymous_constructor] structure Anon where
  v : Nat
class Cls (α : Type) where
  op : α → α
  op_op : ∀ a, op (op a) = a
attribute [simp] Cls.op_op
class abbrev Both (α : Type) := Inhabited α, Cls α
instance : Cls Bool := ⟨not, by intro a; cases a <;> rfl⟩
@[simp] def unfoldMe (n : Nat) : Nat := n + 1
@[seval] theorem sev (n : Nat) : n + 0 = n := rfl
@[wf_preprocess] theorem wfp (xs : List Nat) : xs.map id = xs := by simp
@[bv_normalize] theorem bvn (x : BitVec 8) : x &&& x = x := by simp
@[bool_to_prop] theorem b2p (a b : Bool) : (a && b) = true ↔ a = true ∧ b = true := by simp
@[implicit_reducible] def impRed : Nat := 1
theorem with_fun_induction (n : Nat) : n = n := rfl
end Attributes
