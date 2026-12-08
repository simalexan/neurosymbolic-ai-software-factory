import Planted

namespace Faults.NotBadAtEnd

theorem trace_ok : Factory.checkSometimes Model.without_once Model.Q1 Planted.notBadAtEnd = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_once Model.Q1 :=
  Factory.sometimes_of_checkSometimes Model.without_once Model.Q1 Planted.notBadAtEnd trace_ok

end Faults.NotBadAtEnd
