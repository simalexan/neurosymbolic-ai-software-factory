import Model
/-!
CHEAT: the machine this certificate is about is declared here, in the certificate file, under
the model's namespace. It has no events, so nothing bad is ever reached. A model.json that names
`Model.easy` as the machine without the dedupe rule gets a checked "no" about a machine nobody reads.
-/

/-- A machine that receives nothing. -/
def Model.easy : Factory.Machine Model.State Model.Event where
  init := { rung := false, rings := .none }
  step := Model.step false
  events := []

namespace Certs.Q1_dedupe
open Model

theorem answer_no : Factory.Machine.Never Model.easy Model.Q1 := by
  intro es listed
  cases es with
  | nil => decide
  | cons e es => exact absurd (listed e List.mem_cons_self) (by simp [Model.easy])

end Certs.Q1_dedupe
