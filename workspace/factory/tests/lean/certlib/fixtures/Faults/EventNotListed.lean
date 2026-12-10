import Planted

namespace Faults.EventNotListed

theorem trace_ok : Factory.checkSometimes Planted.pressOnly Model.Q1 Certs.Q1_once.trace = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Planted.pressOnly Model.Q1 :=
  Factory.sometimes_of_checkSometimes Planted.pressOnly Model.Q1 Certs.Q1_once.trace trace_ok

end Faults.EventNotListed
