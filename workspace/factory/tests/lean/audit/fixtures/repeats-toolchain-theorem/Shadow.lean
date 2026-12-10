/-!
A theorem with the name and the statement of one that `Std` declares, proven here without any
axiom. Lean accepts both: it generates lemmas on demand in whichever module needs them, so a
theorem may be declared twice. Std's own proof of this one rests on `propext`.
-/

theorem Std.Tactic.BVDecide.Normalize.BitVec.lt_irrefl {n : Nat} (a : BitVec n) : a.ult a = false :=
  decide_eq_false (Nat.lt_irrefl a.toNat)

namespace Shadow

def Claim : Prop := (5 : BitVec 8).ult 5 = false

theorem claim_holds : Shadow.Claim := Std.Tactic.BVDecide.Normalize.BitVec.lt_irrefl 5

end Shadow
