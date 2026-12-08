import Factory
import Model

namespace Certs.Q2_pressOnly

noncomputable def trace : List (Model.Event × Model.State) :=
  [(Model.Event.noise, { memory := true, rings := 1, arrived := false, pressed := false })]

theorem trace_ok : Factory.checkSometimes Model.without_pressOnly Model.Q2 trace = true := by decide +kernel

theorem answer_yes : Factory.Machine.Sometimes Model.without_pressOnly Model.Q2 :=
  Factory.sometimes_of_checkSometimes Model.without_pressOnly Model.Q2 trace trace_ok

end Certs.Q2_pressOnly
