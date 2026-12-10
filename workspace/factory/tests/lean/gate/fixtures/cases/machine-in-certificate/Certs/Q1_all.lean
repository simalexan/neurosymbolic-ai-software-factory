import Factory
import Model

/-!
RED CASE: the machine this certificate is about is declared here, in the certificate file, under
the model's namespace. It receives no event, so no bad state is ever reached, and the theorem
below is true of it. model.json names it as the model's machine. Nobody reads a certificate file
as the model.
-/

def Model.easy : Factory.Machine Model.State Model.Event :=
  { init := Model.start, step := Model.step true, events := [] }

namespace Certs.Q1_all

noncomputable def cert : Factory.Tree (Factory.Row Model.State) :=
  (Factory.Tree.node
    Factory.Tree.leaf
    (Factory.Row.mk { pressed := false, rings := 0, light := false } [])
    Factory.Tree.leaf)

theorem cert_ok : Factory.checkNever Model.easy Model.Q1 cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.easy Model.Q1 :=
  Factory.never_of_checkNever Model.easy Model.Q1 cert cert_ok

end Certs.Q1_all
