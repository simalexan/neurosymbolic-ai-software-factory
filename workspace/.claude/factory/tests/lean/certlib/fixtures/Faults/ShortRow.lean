import Planted

namespace Faults.ShortRow

theorem cert_ok : Factory.checkNever Model.machine Model.Q1 Planted.shortRow = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkNever Model.machine Model.Q1 Planted.shortRow cert_ok

end Faults.ShortRow
