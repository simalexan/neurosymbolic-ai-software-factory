import Factory
import Model

namespace Certs.Q1_once

noncomputable def trace : List (Model.Event × Model.State) :=
  [(Model.Event.press, { pressed := true, rings := 0, light := false }),
   (Model.Event.ring, { pressed := true, rings := 1, light := false }),
   (Model.Event.ring, { pressed := true, rings := 2, light := false })]

theorem trace_ok : Factory.checkSometimes Model.without_once Model.Q1 trace = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_once Model.Q1 :=
  Factory.sometimes_of_checkSometimes Model.without_once Model.Q1 trace trace_ok

end Certs.Q1_once
