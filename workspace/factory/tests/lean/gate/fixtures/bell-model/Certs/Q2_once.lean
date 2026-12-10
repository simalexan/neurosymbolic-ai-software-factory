import Factory
import Model

namespace Certs.Q2_once

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      (Factory.Tree.node
        (Factory.Tree.node
          Factory.Tree.leaf
          (Factory.Row.mk { pressed := true, rings := 2, light := true } [7, 7, 5])
          Factory.Tree.leaf)
        (Factory.Row.mk { pressed := true, rings := 1, light := false } [3, 5, 6])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := true, rings := 0, light := false } [1, 3, 4])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 2, light := false } [5, 5, 7])
        Factory.Tree.leaf))
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    (Factory.Tree.node
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 6, 1])
        Factory.Tree.leaf)
      (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
      (Factory.Tree.node
        Factory.Tree.leaf
        (Factory.Row.mk { pressed := true, rings := 1, light := true } [6, 7, 3])
        Factory.Tree.leaf)))

theorem cert_ok : Factory.checkNever Model.without_once Model.Q2 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.without_once Model.Q2 :=
  Factory.never_of_checkNever Model.without_once Model.Q2 cert cert_ok

end Certs.Q2_once
