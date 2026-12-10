/-
Factory.Tree: a binary tree addressed by index, so the kernel finds row `i` of a
certificate in about log2(i) steps. A list costs `i` steps for the same lookup; the scout
measured a check over a list running out of time at 2,000 states.

Index 0 is the root. An odd index `i` lives in the left subtree at `(i - 1) / 2`, an even
index `i > 0` in the right subtree at `(i - 2) / 2`.

The functions are written with recursors on purpose. The kernel takes fewer reduction
steps on them than on what the equation compiler produces, and the code generator does not
compile recursors, which is why they are `noncomputable`. They exist only to be reduced by
the kernel inside `decide +kernel`. Each has its defining equations stated as theorems that
hold by `rfl`, so what it computes can be read without reading a recursor.
-/
set_option autoImplicit false

namespace Factory

inductive Tree (α : Type) where
  | leaf : Tree α
  | node : Tree α → α → Tree α → Tree α

namespace Tree

variable {α : Type}

/-- The entry at index `i`, if the tree has one there. -/
noncomputable def lookup (t : Tree α) : Nat → Option α :=
  Tree.rec (motive := fun _ => Nat → Option α) (fun _ => none)
    (fun _ a _ left right i =>
      Nat.rec (motive := fun _ => Option α) (some a)
        (fun j _ => cond (Nat.beq (Nat.mod j 2) 0) (left (Nat.div j 2)) (right (Nat.div j 2))) i)
    t

theorem lookup_leaf (i : Nat) : (leaf : Tree α).lookup i = none := rfl

theorem lookup_node_zero (l : Tree α) (a : α) (r : Tree α) : (node l a r).lookup 0 = some a := rfl

theorem lookup_node_succ (l : Tree α) (a : α) (r : Tree α) (j : Nat) :
    (node l a r).lookup (j + 1) =
      cond (Nat.beq (Nat.mod j 2) 0) (l.lookup (Nat.div j 2)) (r.lookup (Nat.div j 2)) := rfl

/-- `p` holds of every entry of the tree. -/
noncomputable def all (p : α → Bool) (t : Tree α) : Bool :=
  Tree.rec (motive := fun _ => Bool) true
    (fun _ a _ left right => cond (p a) (cond left right false) false) t

theorem all_leaf (p : α → Bool) : (leaf : Tree α).all p = true := rfl

theorem all_node (p : α → Bool) (l : Tree α) (a : α) (r : Tree α) :
    (node l a r).all p = cond (p a) (cond (l.all p) (r.all p) false) false := rfl

/-- What a passed `all` is worth: `p` holds of whatever `lookup` can return. -/
theorem all_lookup {p : α → Bool} : ∀ (t : Tree α), t.all p = true →
    ∀ (i : Nat) (a : α), t.lookup i = some a → p a = true := by
  intro t
  induction t with
  | leaf => intro _ i a h; rw [lookup_leaf] at h; cases h
  | node l b r ihl ihr =>
    intro h i a hg
    rw [all_node] at h
    cases hb : p b with
    | false => rw [hb] at h; cases h
    | true =>
      rw [hb] at h
      cases hl : l.all p with
      | false => rw [hl] at h; cases h
      | true =>
        rw [hl] at h
        cases i with
        | zero =>
          rw [lookup_node_zero] at hg
          cases hg
          exact hb
        | succ j =>
          rw [lookup_node_succ] at hg
          cases hj : Nat.beq (Nat.mod j 2) 0 with
          | true => rw [hj] at hg; exact ihl hl _ a hg
          | false => rw [hj] at hg; exact ihr h _ a hg

/-- The three facts that put a node's check together from its parts. A large certificate
is checked in pieces, one kernel run each, and joined with this. -/
theorem all_node_intro {p : α → Bool} {l : Tree α} {a : α} {r : Tree α}
    (ha : p a = true) (hl : l.all p = true) (hr : r.all p = true) :
    (node l a r).all p = true := by
  rw [all_node, ha, hl, hr]
  rfl

end Tree

end Factory
