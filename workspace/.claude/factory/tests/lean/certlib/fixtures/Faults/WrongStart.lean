import Planted

namespace Faults.WrongStart

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 Planted.wrongStart = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 Planted.wrongStart cert_ok

end Faults.WrongStart
