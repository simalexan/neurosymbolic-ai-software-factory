/-
Factory.CheckNever: the checker for a "no" answer and its soundness theorem.

`checkNever M bad cert = true` is a closed Bool equation, so `by decide +kernel` settles it
by evaluation in the kernel. `never_of_checkNever` turns it into `M.Never bad`.

A large certificate is checked in pieces: `checkStart` once, `checkRow` for each row near
the root, `checkRows` for each subtree below, each in its own theorem so the kernel drops
its caches in between. `checkRows_node` and `checkNever_of_rows` join the pieces.
-/
import Factory.Rows

set_option autoImplicit false

namespace Factory

variable {σ ε : Type}

/-- Row `r` passes against the whole certificate `cert`. -/
noncomputable def checkRow [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop) [DecidablePred bad]
    (cert : Tree (Row σ)) (r : Row σ) : Bool :=
  rowOk M bad (stateAt cert) r

/-- Every row of the subtree `part` passes against the whole certificate `cert`. -/
noncomputable def checkRows [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] (cert part : Tree (Row σ)) : Bool :=
  part.all (checkRow M bad cert)

/-- The whole check for a "no" answer. -/
noncomputable def checkNever [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] (cert : Tree (Row σ)) : Bool :=
  cond (checkStart M cert) (checkRows M bad cert cert) false

theorem checkRows_leaf [DecidableEq σ] {M : Machine σ ε} {bad : σ → Prop} [DecidablePred bad]
    {cert : Tree (Row σ)} : checkRows M bad cert Tree.leaf = true := rfl

theorem checkRows_node [DecidableEq σ] {M : Machine σ ε} {bad : σ → Prop} [DecidablePred bad]
    {cert l : Tree (Row σ)} {a : Row σ} {r : Tree (Row σ)}
    (ha : checkRow M bad cert a = true) (hl : checkRows M bad cert l = true)
    (hr : checkRows M bad cert r = true) : checkRows M bad cert (Tree.node l a r) = true :=
  Tree.all_node_intro ha hl hr

theorem checkNever_of_rows [DecidableEq σ] {M : Machine σ ε} {bad : σ → Prop}
    [DecidablePred bad] {cert : Tree (Row σ)} (hstart : checkStart M cert = true)
    (hrows : checkRows M bad cert cert = true) : checkNever M bad cert = true := by
  unfold checkNever
  rw [hstart, hrows]
  rfl

theorem never_of_checkNever [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] (cert : Tree (Row σ)) (h : checkNever M bad cert = true) :
    M.Never bad := by
  unfold checkNever at h
  cases hs : checkStart M cert with
  | false => rw [hs] at h; cases h
  | true =>
    rw [hs] at h
    have hrows : checkRows M bad cert cert = true := h
    apply never_of_rows M bad (stateAt cert) hs
    intro i t hit
    have ⟨r, hl, hr⟩ := stateAt_some hit
    exact ⟨r, hr, Tree.all_lookup cert hrows i r hl⟩

end Factory
