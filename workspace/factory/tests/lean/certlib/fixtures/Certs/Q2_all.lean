import Factory
import Model

namespace Certs.Q2_all

noncomputable def cert_c0 : Factory.Tree (Factory.Row Model.State) :=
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

noncomputable def cert_c1 : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    (Factory.Tree.node
      Factory.Tree.leaf
      (Factory.Row.mk { pressed := true, rings := 0, light := true } [4, 5, 1])
      Factory.Tree.leaf)
    (Factory.Row.mk { pressed := false, rings := 0, light := true } [4, 2, 0])
    Factory.Tree.leaf)

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    cert_c0
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [1, 0, 2])
    cert_c1)

theorem chunk_0 : Factory.checkRows Model.machine Model.Q2 cert cert_c0 = true := by decide +kernel

theorem chunk_1 : Factory.checkRows Model.machine Model.Q2 cert cert_c1 = true := by decide +kernel

theorem rows_ok : Factory.checkRows Model.machine Model.Q2 cert cert = true :=
  (Factory.checkRows_node (by decide +kernel) chunk_0 chunk_1)

theorem start_ok : Factory.checkStart Model.machine cert = true := by decide +kernel

theorem cert_ok : Factory.checkNever Model.machine Model.Q2 cert = true :=
  Factory.checkNever_of_rows start_ok rows_ok

theorem answer_no : Factory.Machine.Never Model.machine Model.Q2 :=
  Factory.never_of_checkNever Model.machine Model.Q2 cert cert_ok

end Certs.Q2_all
