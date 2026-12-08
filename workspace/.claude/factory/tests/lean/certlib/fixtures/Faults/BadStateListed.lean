import Planted

namespace Faults.BadStateListed

theorem cert_ok : Factory.checkNever Model.machine Planted.Rang Certs.Q1_all.cert = true := by decide +kernel

theorem answer_no : Factory.Machine.Never Model.machine Planted.Rang :=
  Factory.never_of_checkNever Model.machine Planted.Rang Certs.Q1_all.cert cert_ok

end Faults.BadStateListed
