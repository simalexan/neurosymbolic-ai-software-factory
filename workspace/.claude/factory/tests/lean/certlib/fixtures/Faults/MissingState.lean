import Planted

namespace Faults.MissingState

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 Planted.missingState = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 Planted.missingState cert_ok

end Faults.MissingState
