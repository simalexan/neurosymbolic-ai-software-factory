import Std
/-! Honest code that imports `Std`: hash maps, hash sets, a product state space. -/
namespace StdUse
structure Order where
  id : Nat
  paid : Bool
  deriving DecidableEq, Repr, BEq, Hashable

def table : Std.HashMap Nat Bool := ({} : Std.HashMap Nat Bool).insert 1 true

theorem hm : (({} : Std.HashMap Nat Nat).insert 1 2)[1]? = some 2 := by simp

def dedupe (xs : List Nat) : List Nat :=
  (xs.foldl (fun (acc : Std.HashSet Nat × List Nat) x =>
    if acc.1.contains x then acc else (acc.1.insert x, x :: acc.2)) ({}, [])).2.reverse

abbrev S := Fin 6 × Fin 6 × Bool
def stepS (s : S) (e : Fin 3) : S :=
  match e with
  | 0 => (s.1 + 1, s.2.1, s.2.2)
  | 1 => (s.1, s.2.1 + s.1, !s.2.2)
  | _ => (s.2.1, s.1, s.2.2)
def allS : List S :=
  (List.finRange 6).flatMap fun a => (List.finRange 6).flatMap fun b => [(a, b, true), (a, b, false)]
theorem closedS :
    (allS.all fun s => (List.finRange 3).all fun e => allS.contains (stepS s e)) = true := by
  decide +kernel
end StdUse
