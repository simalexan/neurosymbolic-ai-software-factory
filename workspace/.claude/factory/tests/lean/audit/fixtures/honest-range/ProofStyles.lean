import Recursion
/-! Honest code: the tactics and proof terms a component is likely to use. Calibrates `flags` and `tables`. -/
namespace ProofStyles
open Recursion Inductives

theorem t_simp (a b : Nat) : a + b = b + a := by simp [Nat.add_comm]
theorem t_omega (a b : Nat) (h : a < b) : a + 1 ≤ b := by omega
theorem t_decide : (List.range 20).all (fun n => n * n % 4 != 2) = true := by decide
theorem t_decide_k : (List.range 300).all (fun n => n * n % 4 != 2) = true := by decide +kernel
theorem t_induct (n : Nat) : 0 + n = n := by
  induction n with
  | zero => rfl
  | succ k ih => rw [Nat.add_succ, ih]
theorem t_cases (b : Bool) : b = true ∨ b = false := by cases b <;> simp
theorem t_exists : ∃ n : Nat, n * n = 49 := ⟨7, rfl⟩
theorem t_classical (p : Prop) : p ∨ ¬ p := Classical.em p
theorem t_funext : (fun x : Nat => x + 0) = (fun x => x) := by funext x; simp
theorem t_calc (a b c : Nat) (h1 : a = b) (h2 : b = c) : a = c :=
  calc a = b := h1
    _ = c := h2
theorem t_obtain (h : ∃ n : Nat, n > 3 ∧ n < 5) : ∃ n : Nat, n = 4 := by
  obtain ⟨n, h1, h2⟩ := h
  exact ⟨4, rfl⟩
theorem t_grind (a b : Nat) (h : a ≤ b) : a ≤ b + 1 := by grind
theorem t_split (n : Nat) : (if n = 0 then 1 else 2) > 0 := by split <;> decide
theorem t_rcases (h : 1 = 1 ∧ 2 = 2) : 2 = 2 := by rcases h with ⟨_, h2⟩; exact h2
theorem t_bv (x : BitVec 8) : x &&& x = x := by simp
theorem t_string : "paid".length = 4 := by decide
theorem t_absurd : ¬ (∀ n : Nat, n < 3) := fun h => absurd (h 5) (by decide)
@[simp] theorem my_simp (n : Nat) : n + 0 = n := rfl
theorem use_simp (n : Nat) : (n + 0) + 0 = n := by simp
theorem t_match (t : Tree) : Tree.size t ≥ 0 := by
  match t with
  | .leaf => exact Nat.le_refl _
  | .node _ _ _ => exact Nat.zero_le _
theorem t_nomatch (h : False) : 1 = 2 := nomatch h
private theorem priv_helper : 1 + 1 = 2 := rfl
theorem use_priv : 1 + 1 = 2 := priv_helper
theorem t_show : 2 + 2 = 4 := show 2 + 2 = 4 from rfl
theorem t_subst (a b : Nat) (h : a = b) : b = a := h ▸ rfl
theorem t_nat_rec (n : Nat) : n = n := Nat.rec rfl (fun _ _ => rfl) n
theorem t_exact_decide : 10 < 20 := by exact (by decide)
theorem t_simp_arith (a : Nat) : a + 2 > a := by simp
theorem t_anon (p q : Prop) (hp : p) (hq : q) : p ∧ q := ⟨hp, hq⟩
theorem t_constructor (p q : Prop) (hp : p) (hq : q) : p ∧ q := by constructor <;> assumption
theorem t_ne : (3 : Nat) ≠ 4 := by decide
theorem t_fin : ∀ i : Fin 4, i.val < 4 := by decide
theorem t_list : [1, 2, 3].map (· + 1) = [2, 3, 4] := rfl
theorem t_injection (a b : Nat) (h : Nat.succ a = Nat.succ b) : a = b := by injection h
theorem t_contra (h : 1 = 2) : False := by contradiction
theorem t_exfalso (h : False) : 3 = 4 := by exfalso; exact h
theorem t_unfold : halve 0 = 0 := by unfold halve; simp
theorem t_rw (a b : Nat) (h : a = b) : a + 0 = b := by rw [Nat.add_zero, h]
theorem t_wf : gcd' 4 6 = 2 := by simp [gcd']
end ProofStyles
