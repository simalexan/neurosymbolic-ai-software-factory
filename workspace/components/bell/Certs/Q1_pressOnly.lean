import Factory
import Model

namespace Certs.Q1_pressOnly

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { memory := true, rings := 1, arrived := true, pressed := true } [1, 1, 1])
      Factory.Tree.leaf)
    (Factory.Row.mk { memory := false, rings := 0, arrived := false, pressed := false } [1, 2, 0])
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { memory := true, rings := 1, arrived := false, pressed := false } [1, 2, 2])
      Factory.Tree.leaf))

theorem cert_ok : Factory.checkNever Model.without_pressOnly Model.Q1 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.without_pressOnly Model.Q1 :=
  Factory.never_of_checkNever Model.without_pressOnly Model.Q1 cert cert_ok

end Certs.Q1_pressOnly
