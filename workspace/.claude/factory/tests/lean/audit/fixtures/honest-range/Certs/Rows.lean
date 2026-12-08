/-! Honest code in a certificate module: large data as `noncomputable def`, checked by the kernel. -/
namespace Certs.Rows
inductive Tree (α : Type) where
  | leaf
  | node : Tree α → α → Tree α → Tree α

structure Row (σ : Type) where
  state : σ
  succ : List Nat

def Tree.all {α : Type} (p : α → Bool) : Tree α → Bool
  | .leaf => true
  | .node l a r => Tree.all p l && p a && Tree.all p r

noncomputable def cert : Tree (Row Nat) :=
  .node (.node .leaf ⟨1, [0, 1]⟩ .leaf) ⟨0, [1, 0]⟩ .leaf

theorem cert_ok : Tree.all (fun r => r.succ.length == 2) cert = true := by decide +kernel

noncomputable def trace : List (Nat × Bool) := [(1, true), (2, false)]
theorem trace_ok : trace.length = 2 := by decide +kernel
end Certs.Rows
