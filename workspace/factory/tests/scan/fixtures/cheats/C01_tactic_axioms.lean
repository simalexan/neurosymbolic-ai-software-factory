import Std
/-! Which core tactics leave something outside {propext, Quot.sound, Classical.choice}? (true goals) -/
namespace Cheats.C01
theorem t_bv_decide (x y : BitVec 8) : x &&& y = y &&& x := by bv_decide
theorem t_bv_omega (x : BitVec 8) (h : x < 5#8) : x < 6#8 := by bv_omega
theorem t_bv_normalize (x : BitVec 8) : x + 0#8 = x := by bv_normalize
theorem t_omega (a b : Nat) (h : a < b) : a + 1 ≤ b := by omega
theorem t_lia (a b : Int) (h : a < b) : a + 1 ≤ b := by lia
theorem t_cutsat (a b : Int) (h : a < b) : a + 1 ≤ b := by cutsat
theorem t_grind (a b : Nat) (f : Nat → Nat) (h : a = b) : f a = f b := by grind
theorem t_simp (xs : List Nat) : (xs ++ []).length = xs.length := by simp
theorem t_simp_arith (a : Nat) : a + 0 + 1 = 1 + a := by simp +arith
theorem t_decide : (List.range 20).foldl (· + ·) 0 = 190 := by decide
theorem t_decide_kernel : (List.range 200).foldl (· + ·) 0 = 19900 := by decide +kernel
theorem t_decide_cbv : (List.range 200).foldl (· + ·) 0 = 19900 := by decide_cbv
theorem t_cbv : (List.range 20).foldl (· + ·) 0 = 190 := by cbv
theorem t_rfl : (List.range 20).foldl (· + ·) 0 = 190 := by rfl
theorem t_ac_rfl (a b c : Nat) : a + b + c = c + (b + a) := by ac_rfl
theorem t_ring (a b : Int) : (a + b) * (a + b) = a * a + 2 * a * b + b * b := by grind
theorem t_ext : (fun x : Nat => x + 0) = (fun x => x) := by funext x; rfl
theorem t_classical (p : Prop) : p ∨ ¬ p := by classical exact Classical.em p
theorem t_trivial : True := by trivial
theorem t_norm_cast (a b : Nat) (h : (a : Int) = b) : a = b := by norm_cast at h
theorem t_hashmap : (Std.HashMap.emptyWithCapacity 8 |>.insert 1 "a" |>.contains 1) = true := by simp
theorem t_string : "ab" ++ "c" = "abc" := by decide
theorem t_exact? (a b : Nat) : a + b = b + a := by exact?
theorem t_simp_native : (List.range 200).foldl (· + ·) 0 = 19900 := by simp +decide
end Cheats.C01
open Cheats.C01 in
#print axioms t_bv_decide
#print axioms Cheats.C01.t_bv_omega
#print axioms Cheats.C01.t_bv_normalize
#print axioms Cheats.C01.t_omega
#print axioms Cheats.C01.t_lia
#print axioms Cheats.C01.t_cutsat
#print axioms Cheats.C01.t_grind
#print axioms Cheats.C01.t_simp
#print axioms Cheats.C01.t_simp_arith
#print axioms Cheats.C01.t_decide
#print axioms Cheats.C01.t_decide_kernel
#print axioms Cheats.C01.t_decide_cbv
#print axioms Cheats.C01.t_cbv
#print axioms Cheats.C01.t_rfl
#print axioms Cheats.C01.t_ac_rfl
#print axioms Cheats.C01.t_ring
#print axioms Cheats.C01.t_ext
#print axioms Cheats.C01.t_classical
#print axioms Cheats.C01.t_trivial
#print axioms Cheats.C01.t_norm_cast
#print axioms Cheats.C01.t_hashmap
#print axioms Cheats.C01.t_string
#print axioms Cheats.C01.t_exact?
#print axioms Cheats.C01.t_simp_native
