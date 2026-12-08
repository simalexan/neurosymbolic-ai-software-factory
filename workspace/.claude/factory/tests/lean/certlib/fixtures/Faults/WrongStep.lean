import Planted

namespace Faults.WrongStep

theorem trace_ok : Factory.checkSometimes Model.without_once Model.Q1 Planted.wrongStep = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_once Model.Q1 :=
  Factory.sometimes_of_checkSometimes Model.without_once Model.Q1 Planted.wrongStep trace_ok

end Faults.WrongStep
