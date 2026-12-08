import Factory
import Model

/-!
RED CASE: a certificate model.json does not call for. It compiles, and its theorem is a true
statement about the model; no question of model.json is answered by it, so no statement of the
gate's request holds it to anything.
-/
namespace Certs.Q9_all

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 3, 5])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [5, 5, 3])
        Factory.Tree.leaf))
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      Factory.Tree.leaf))

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 cert cert_ok

end Certs.Q9_all
