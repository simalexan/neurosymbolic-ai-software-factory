import Factory
import Model
import Certs.Q1_all

namespace Split

theorem closed_ok : Factory.checkClosed Model.machine Certs.Q1_all.cert = true := by decide +kernel

theorem q1_none_bad : Factory.checkNoneBad Model.Q1 Certs.Q1_all.cert = true := by decide +kernel

theorem q1 : Factory.Machine.Never Model.machine Model.Q1 :=
  Factory.never_of_checkClosed Model.machine Model.Q1 Certs.Q1_all.cert closed_ok q1_none_bad

theorem q2_none_bad : Factory.checkNoneBad Model.Q2 Certs.Q1_all.cert = true := by decide +kernel

theorem q2 : Factory.Machine.Never Model.machine Model.Q2 :=
  Factory.never_of_checkClosed Model.machine Model.Q2 Certs.Q1_all.cert closed_ok q2_none_bad

theorem q1_all_lists (es : List Model.Event) : ¬ Model.Q1 (Model.machine.run Model.machine.init es) :=
  q1.all_lists Model.events_complete es

end Split
