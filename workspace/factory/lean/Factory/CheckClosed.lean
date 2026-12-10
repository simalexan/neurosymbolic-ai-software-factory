/-
Factory.CheckClosed: the "no" check split in two, for several questions about one machine.

`checkClosed M cert` is the part that does not mention the question: the start state is
listed and every step from a listed state lands on a listed state. It costs almost the
whole check and is done once. `checkNoneBad bad cert` is one cheap pass per question.
-/
import Factory.Rows

set_option autoImplicit false

namespace Factory

variable {σ ε : Type}

/-- The successors of row `r` check out against the whole certificate `cert`. -/
noncomputable def checkClosedRow [DecidableEq σ] (M : Machine σ ε) (cert : Tree (Row σ))
    (r : Row σ) : Bool :=
  succOk M (stateAt cert) r.state M.events r.succ

/-- Every row of the subtree `part` has its successors on the list. -/
noncomputable def checkClosedRows [DecidableEq σ] (M : Machine σ ε) (cert part : Tree (Row σ)) :
    Bool :=
  part.all (checkClosedRow M cert)

/-- The list holds the start state and is closed under every machine event. -/
noncomputable def checkClosed [DecidableEq σ] (M : Machine σ ε) (cert : Tree (Row σ)) : Bool :=
  cond (checkStart M cert) (checkClosedRows M cert cert) false

/-- The state of row `r` is not bad. -/
def notBad (bad : σ → Prop) [DecidablePred bad] (r : Row σ) : Bool :=
  cond (decide (bad r.state)) false true

/-- No state in the subtree `part` is bad. -/
noncomputable def checkNoneBad (bad : σ → Prop) [DecidablePred bad] (part : Tree (Row σ)) : Bool :=
  part.all (notBad bad)

theorem checkClosedRows_leaf [DecidableEq σ] {M : Machine σ ε} {cert : Tree (Row σ)} :
    checkClosedRows M cert Tree.leaf = true := rfl

theorem checkClosedRows_node [DecidableEq σ] {M : Machine σ ε} {cert l : Tree (Row σ)}
    {a : Row σ} {r : Tree (Row σ)} (ha : checkClosedRow M cert a = true)
    (hl : checkClosedRows M cert l = true) (hr : checkClosedRows M cert r = true) :
    checkClosedRows M cert (Tree.node l a r) = true :=
  Tree.all_node_intro ha hl hr

theorem checkClosed_of_rows [DecidableEq σ] {M : Machine σ ε} {cert : Tree (Row σ)}
    (hstart : checkStart M cert = true) (hrows : checkClosedRows M cert cert = true) :
    checkClosed M cert = true := by
  unfold checkClosed
  rw [hstart, hrows]
  rfl

theorem checkNoneBad_leaf {bad : σ → Prop} [DecidablePred bad] :
    checkNoneBad bad (Tree.leaf : Tree (Row σ)) = true := rfl

theorem checkNoneBad_node {bad : σ → Prop} [DecidablePred bad] {l : Tree (Row σ)} {a : Row σ}
    {r : Tree (Row σ)} (ha : notBad bad a = true) (hl : checkNoneBad bad l = true)
    (hr : checkNoneBad bad r = true) : checkNoneBad bad (Tree.node l a r) = true :=
  Tree.all_node_intro ha hl hr

theorem never_of_checkClosed [DecidableEq σ] (M : Machine σ ε) (bad : σ → Prop)
    [DecidablePred bad] (cert : Tree (Row σ)) (hclosed : checkClosed M cert = true)
    (hnone : checkNoneBad bad cert = true) : M.Never bad := by
  unfold checkClosed at hclosed
  cases hs : checkStart M cert with
  | false => rw [hs] at hclosed; cases hclosed
  | true =>
    rw [hs] at hclosed
    have hrows : checkClosedRows M cert cert = true := hclosed
    apply never_of_rows M bad (stateAt cert) hs
    intro i t hit
    have ⟨r, hl, hr⟩ := stateAt_some hit
    refine ⟨r, hr, ?_⟩
    have hsucc : succOk M (stateAt cert) r.state M.events r.succ = true :=
      Tree.all_lookup cert hrows i r hl
    have hnot : notBad bad r = true := Tree.all_lookup cert hnone i r hl
    unfold notBad at hnot
    unfold rowOk
    cases hd : decide (bad r.state) with
    | true => rw [hd] at hnot; cases hnot
    | false => exact hsucc

end Factory
