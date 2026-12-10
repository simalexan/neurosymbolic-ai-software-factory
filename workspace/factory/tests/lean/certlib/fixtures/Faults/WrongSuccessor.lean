import Planted

namespace Faults.WrongSuccessor

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 Planted.wrongSuccessor = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 Planted.wrongSuccessor cert_ok

end Faults.WrongSuccessor
